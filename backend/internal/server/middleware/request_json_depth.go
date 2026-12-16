package middleware

// DefaultMaxGatewayJSONDepth bounds JSON object/array nesting depth on gateway
// request bodies to prevent recursive JSON parser stack-overflow / CPU DoS
// (e.g. deeply nested `[[[[...` or `{"a":{"a":...` payloads).
const DefaultMaxGatewayJSONDepth = 128

// ExceedsJSONNestingDepth performs a single-pass, zero-allocation scan over body
// and returns true if JSON object/array nesting exceeds maxDepth. String literals
// and escaped characters (\" and \\) are skipped so braces/brackets inside user
// prompts never trigger false positives.
func ExceedsJSONNestingDepth(body []byte, maxDepth int) bool {
	if maxDepth <= 0 || len(body) == 0 {
		return false
	}
	// Skip leading whitespace.
	i := 0
	for i < len(body) {
		switch body[i] {
		case ' ', '\t', '\r', '\n':
			i++
			continue
		}
		break
	}
	if i >= len(body) || (body[i] != '{' && body[i] != '[') {
		return false
	}

	depth := 0
	inString := false
	escaped := false
	for ; i < len(body); i++ {
		b := body[i]
		if inString {
			if escaped {
				escaped = false
				continue
			}
			if b == '\\' {
				escaped = true
				continue
			}
			if b == '"' {
				inString = false
			}
			continue
		}
		switch b {
		case '"':
			inString = true
		case '{', '[':
			depth++
			if depth > maxDepth {
				return true
			}
		case '}', ']':
			if depth > 0 {
				depth--
			}
		}
	}
	return false
}
