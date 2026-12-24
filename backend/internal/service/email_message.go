package service

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"html"
	"mime"
	"mime/quotedprintable"
	"net/mail"
	"regexp"
	"strings"
	"time"
)

var (
	emailStripBlockRe = regexp.MustCompile(`(?is)<(head|style|script)\b[^>]*>.*?</(?:head|style|script)>`)
	emailAnchorRe     = regexp.MustCompile(`(?is)<a\b[^>]*href=["'](https?://[^"']+)["'][^>]*>(.*?)</a>`)
	emailBlockBreakRe = regexp.MustCompile(`(?is)<\s*(?:br\s*/?|/(?:p|div|tr|li|h[1-6]|table))\s*>`)
	emailCellSepRe    = regexp.MustCompile(`(?is)</\s*td\s*>`)
	emailAnyTagRe     = regexp.MustCompile(`(?is)<[^>]+>`)
	emailMultiSpaceRe = regexp.MustCompile(`[ \t]{2,}`)
	emailMultiBlankRe = regexp.MustCompile(`\n{3,}`)
)

type smtpMessage struct {
	envelopeFrom string
	envelopeTo   string
	data         []byte
}

func htmlToPlainText(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return ""
	}
	if !strings.Contains(trimmed, "<") {
		return trimmed
	}
	s := emailStripBlockRe.ReplaceAllString(trimmed, "")
	s = emailAnchorRe.ReplaceAllStringFunc(s, func(match string) string {
		parts := emailAnchorRe.FindStringSubmatch(match)
		if len(parts) < 3 {
			return match
		}
		href := strings.TrimSpace(html.UnescapeString(parts[1]))
		label := strings.TrimSpace(html.UnescapeString(emailAnyTagRe.ReplaceAllString(parts[2], "")))
		if label == "" || strings.Contains(label, href) {
			return href
		}
		return label + " (" + href + ")"
	})
	s = emailBlockBreakRe.ReplaceAllString(s, "\n")
	s = emailCellSepRe.ReplaceAllString(s, "  ")
	s = emailAnyTagRe.ReplaceAllString(s, "")
	s = html.UnescapeString(s)
	s = strings.ReplaceAll(s, "\r\n", "\n")
	s = strings.ReplaceAll(s, "\r", "\n")
	lines := strings.Split(s, "\n")
	cleaned := make([]string, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(emailMultiSpaceRe.ReplaceAllString(line, " "))
		cleaned = append(cleaned, line)
	}
	out := strings.TrimSpace(emailMultiBlankRe.ReplaceAllString(strings.Join(cleaned, "\n"), "\n\n"))
	if out == "" {
		return trimmed
	}
	return out
}

func generateMIMEBoundary() (string, error) {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return "ohlao-alt-" + hex.EncodeToString(buf), nil
}

func writeQuotedPrintablePart(buf *bytes.Buffer, contentType, content string) error {
	fmt.Fprintf(buf, "Content-Type: %s; charset=UTF-8\r\n", contentType)
	_, _ = buf.WriteString("Content-Transfer-Encoding: quoted-printable\r\n\r\n")
	w := quotedprintable.NewWriter(buf)
	if _, err := w.Write([]byte(content)); err != nil {
		return fmt.Errorf("encode %s body: %w", contentType, err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("close %s body encoder: %w", contentType, err)
	}
	_, _ = buf.WriteString("\r\n")
	return nil
}

func buildSMTPMessage(config *SMTPConfig, to, subject, body string) (smtpMessage, error) {
	if config == nil {
		return smtpMessage{}, errors.New("missing SMTP configuration")
	}

	fromAddress, err := parseSMTPAddress(config.From, "from")
	if err != nil {
		return smtpMessage{}, err
	}
	recipientAddress, err := parseSMTPAddress(to, "recipient")
	if err != nil {
		return smtpMessage{}, err
	}
	messageID, err := generateEmailMessageID(fromAddress.Address, config.Host)
	if err != nil {
		return smtpMessage{}, fmt.Errorf("generate message ID: %w", err)
	}
	boundary, err := generateMIMEBoundary()
	if err != nil {
		return smtpMessage{}, fmt.Errorf("generate MIME boundary: %w", err)
	}

	fromName := sanitizeEmailHeader(config.FromName)
	if strings.TrimSpace(fromName) == "" {
		fromName = fromAddress.Name
	}
	fromHeader := (&mail.Address{
		Name:    fromName,
		Address: fromAddress.Address,
	}).String()
	toHeader := (&mail.Address{
		Name:    recipientAddress.Name,
		Address: recipientAddress.Address,
	}).String()
	subjectHeader := mime.QEncoding.Encode("UTF-8", sanitizeEmailHeader(subject))
	plainText := htmlToPlainText(body)

	var message bytes.Buffer
	fmt.Fprintf(&message, "From: %s\r\n", fromHeader)
	fmt.Fprintf(&message, "To: %s\r\n", toHeader)
	fmt.Fprintf(&message, "Date: %s\r\n", time.Now().UTC().Format(time.RFC1123Z))
	fmt.Fprintf(&message, "Message-ID: %s\r\n", messageID)
	fmt.Fprintf(&message, "Subject: %s\r\n", subjectHeader)
	_, _ = message.WriteString("Auto-Submitted: auto-generated\r\n")
	_, _ = message.WriteString("X-Auto-Response-Suppress: All\r\n")
	_, _ = message.WriteString("MIME-Version: 1.0\r\n")
	fmt.Fprintf(&message, "Content-Type: multipart/alternative; boundary=\"%s\"\r\n\r\n", boundary)

	fmt.Fprintf(&message, "--%s\r\n", boundary)
	if err := writeQuotedPrintablePart(&message, "text/plain", plainText); err != nil {
		return smtpMessage{}, err
	}
	fmt.Fprintf(&message, "--%s\r\n", boundary)
	if err := writeQuotedPrintablePart(&message, "text/html", body); err != nil {
		return smtpMessage{}, err
	}
	fmt.Fprintf(&message, "--%s--\r\n", boundary)

	return smtpMessage{
		envelopeFrom: fromAddress.Address,
		envelopeTo:   recipientAddress.Address,
		data:         message.Bytes(),
	}, nil
}

func parseSMTPAddress(value, field string) (*mail.Address, error) {
	if strings.ContainsAny(value, "\r\n") {
		return nil, fmt.Errorf("invalid SMTP %s address: contains a line break", field)
	}

	cleaned := strings.TrimSpace(value)
	address, err := mail.ParseAddress(cleaned)
	if err != nil || strings.TrimSpace(address.Address) == "" {
		if err == nil {
			err = fmt.Errorf("address is empty")
		}
		return nil, fmt.Errorf("invalid SMTP %s address: %w", field, err)
	}
	return address, nil
}

func generateEmailMessageID(fromAddress, smtpHost string) (string, error) {
	randomID := make([]byte, 16)
	if _, err := rand.Read(randomID); err != nil {
		return "", err
	}

	domain := strings.TrimSpace(sanitizeEmailHeader(smtpHost))
	if at := strings.LastIndexByte(fromAddress, '@'); at >= 0 && at < len(fromAddress)-1 {
		domain = fromAddress[at+1:]
	}
	domain = strings.Trim(domain, "[]<>")
	if domain == "" {
		domain = "localhost"
	}

	return fmt.Sprintf("<%s@%s>", hex.EncodeToString(randomID), domain), nil
}
