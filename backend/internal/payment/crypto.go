package payment

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"strings"
)

// AES256KeySize is the required key length (in bytes) for AES-256-GCM.
const AES256KeySize = 32

// ProviderConfigEncV1Prefix marks AES-256-GCM encrypted provider configs using
// a domain-separated subkey derived from the server master key.
const ProviderConfigEncV1Prefix = "enc:v1:"

const providerConfigKeyDerivationInfo = "sub2api:payment-provider-config:v1"

// DeriveProviderConfigKey derives a dedicated 32-byte AES-256 key from the
// server master key for encrypting payment provider configs at rest.
func DeriveProviderConfigKey(masterKey []byte) ([]byte, error) {
	if len(masterKey) != AES256KeySize {
		return nil, fmt.Errorf("master key must be %d bytes, got %d", AES256KeySize, len(masterKey))
	}
	mac := hmac.New(sha256.New, masterKey)
	_, _ = mac.Write([]byte(providerConfigKeyDerivationInfo))
	return mac.Sum(nil), nil
}

// EncryptProviderConfig encrypts a provider config map using AES-256-GCM with a
// key derived from masterKey, returning a versioned "enc:v1:<base64>" payload.
func EncryptProviderConfig(cfg map[string]string, masterKey []byte) (string, error) {
	derivedKey, err := DeriveProviderConfigKey(masterKey)
	if err != nil {
		return "", err
	}
	if cfg == nil {
		cfg = map[string]string{}
	}
	plaintext, err := json.Marshal(cfg)
	if err != nil {
		return "", fmt.Errorf("marshal provider config: %w", err)
	}

	block, err := aes.NewCipher(derivedKey)
	if err != nil {
		return "", fmt.Errorf("create AES cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create GCM: %w", err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", fmt.Errorf("generate nonce: %w", err)
	}
	sealed := gcm.Seal(nonce, nonce, plaintext, nil)
	return ProviderConfigEncV1Prefix + base64.StdEncoding.EncodeToString(sealed), nil
}

// DecryptProviderConfig decrypts a stored provider config.
//   - Empty strings return (nil, nil).
//   - Payloads prefixed with "enc:v1:" are decrypted with AES-256-GCM using the
//     server master-derived key and fail closed if the key is missing or invalid.
//   - Unprefixed plaintext JSON is parsed directly for backward compatibility
//     with existing live configurations (e.g., legacy SJ01 channels).
//   - Legacy "iv:authTag:ciphertext" payloads remain supported when masterKey is valid.
func DecryptProviderConfig(stored string, masterKey []byte) (map[string]string, error) {
	if stored == "" {
		return nil, nil
	}
	if strings.HasPrefix(stored, ProviderConfigEncV1Prefix) {
		derivedKey, err := DeriveProviderConfigKey(masterKey)
		if err != nil {
			return nil, fmt.Errorf("decrypt v1 provider config: %w", err)
		}
		encoded := strings.TrimPrefix(stored, ProviderConfigEncV1Prefix)
		raw, err := base64.StdEncoding.DecodeString(encoded)
		if err != nil {
			return nil, fmt.Errorf("decode v1 provider config: %w", err)
		}
		block, err := aes.NewCipher(derivedKey)
		if err != nil {
			return nil, fmt.Errorf("create AES cipher: %w", err)
		}
		gcm, err := cipher.NewGCM(block)
		if err != nil {
			return nil, fmt.Errorf("create GCM: %w", err)
		}
		if len(raw) < gcm.NonceSize()+gcm.Overhead() {
			return nil, fmt.Errorf("invalid v1 provider config ciphertext length")
		}
		nonce := raw[:gcm.NonceSize()]
		ciphertext := raw[gcm.NonceSize():]
		plaintext, err := gcm.Open(nil, nonce, ciphertext, nil)
		if err != nil {
			return nil, fmt.Errorf("decrypt v1 provider config: %w", err)
		}
		var cfg map[string]string
		if err := json.Unmarshal(plaintext, &cfg); err != nil {
			return nil, fmt.Errorf("unmarshal v1 provider config: %w", err)
		}
		return cfg, nil
	}

	var cfg map[string]string
	if err := json.Unmarshal([]byte(stored), &cfg); err == nil {
		return cfg, nil
	}
	if len(masterKey) == AES256KeySize {
		if plaintext, err := Decrypt(stored, masterKey); err == nil {
			if err := json.Unmarshal([]byte(plaintext), &cfg); err == nil {
				return cfg, nil
			}
		}
	}
	slog.Warn("payment provider config unreadable, treating as empty for re-entry",
		"stored_len", len(stored))
	return nil, nil
}

// Encrypt encrypts plaintext using AES-256-GCM with the given 32-byte key.
// The output format is "iv:authTag:ciphertext" where each component is base64-encoded,
// matching the Node.js crypto.ts format for cross-compatibility.
//
// Deprecated: payment provider configs are now stored as plaintext JSON.
// This function is kept only for seeding legacy ciphertext in tests and for
// the transitional Decrypt fallback. Scheduled for removal after all live
// deployments complete migration by re-saving their configs.
func Encrypt(plaintext string, key []byte) (string, error) {
	if len(key) != AES256KeySize {
		return "", fmt.Errorf("encryption key must be %d bytes, got %d", AES256KeySize, len(key))
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return "", fmt.Errorf("create AES cipher: %w", err)
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create GCM: %w", err)
	}

	nonce := make([]byte, gcm.NonceSize()) // 12 bytes for GCM
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", fmt.Errorf("generate nonce: %w", err)
	}

	// Seal appends the ciphertext + auth tag
	sealed := gcm.Seal(nil, nonce, []byte(plaintext), nil)

	// Split sealed into ciphertext and auth tag (last 16 bytes)
	tagSize := gcm.Overhead()
	ciphertext := sealed[:len(sealed)-tagSize]
	authTag := sealed[len(sealed)-tagSize:]

	// Format: iv:authTag:ciphertext (all base64)
	return fmt.Sprintf("%s:%s:%s",
		base64.StdEncoding.EncodeToString(nonce),
		base64.StdEncoding.EncodeToString(authTag),
		base64.StdEncoding.EncodeToString(ciphertext),
	), nil
}

// Decrypt decrypts a ciphertext string produced by Encrypt.
// The input format is "iv:authTag:ciphertext" where each component is base64-encoded.
//
// Deprecated: payment provider configs are now stored as plaintext JSON.
// This function remains only as a read-path fallback for pre-migration
// ciphertext records. Scheduled for removal once all deployments re-save
// their provider configs through the admin UI.
func Decrypt(ciphertext string, key []byte) (string, error) {
	if len(key) != AES256KeySize {
		return "", fmt.Errorf("encryption key must be %d bytes, got %d", AES256KeySize, len(key))
	}

	parts := strings.SplitN(ciphertext, ":", 3)
	if len(parts) != 3 {
		return "", fmt.Errorf("invalid ciphertext format: expected iv:authTag:ciphertext")
	}

	nonce, err := base64.StdEncoding.DecodeString(parts[0])
	if err != nil {
		return "", fmt.Errorf("decode IV: %w", err)
	}

	authTag, err := base64.StdEncoding.DecodeString(parts[1])
	if err != nil {
		return "", fmt.Errorf("decode auth tag: %w", err)
	}

	encrypted, err := base64.StdEncoding.DecodeString(parts[2])
	if err != nil {
		return "", fmt.Errorf("decode ciphertext: %w", err)
	}

	block, err := aes.NewCipher(key)
	if err != nil {
		return "", fmt.Errorf("create AES cipher: %w", err)
	}

	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("create GCM: %w", err)
	}

	// Reconstruct the sealed data: ciphertext + authTag
	sealed := append(encrypted, authTag...)

	plaintext, err := gcm.Open(nil, nonce, sealed, nil)
	if err != nil {
		return "", fmt.Errorf("decrypt: %w", err)
	}

	return string(plaintext), nil
}
