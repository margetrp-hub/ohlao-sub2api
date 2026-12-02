package service

import (
	"errors"
	"net/http"
	"strings"

	"github.com/tidwall/gjson"
)

// upstreamHTTPRejectedBeforeProcessing is only for an actual non-2xx upstream
// HTTP response. Synthetic statuses from SSE, transport errors, or empty output
// do not establish that inference was rejected. Timeouts remain ambiguous even
// when a proxy returns an HTTP response.
func upstreamHTTPRejectedBeforeProcessing(status int, responseBody ...[]byte) bool {
	var body []byte
	if len(responseBody) > 0 {
		body = responseBody[0]
	}
	var envelope gjson.Result
	if gjson.ValidBytes(body) {
		envelope = gjson.ParseBytes(body)
		if hasUpstreamInferenceEvidence(envelope) {
			return false
		}
	}
	switch status {
	case http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound, http.StatusTooManyRequests:
		return true
	case http.StatusInternalServerError, http.StatusServiceUnavailable, 529:
		// A server/proxy failure alone is not evidence of rejection. Require a
		// structured, explicit overload/capacity envelope without result state.
		if !envelope.IsObject() || !envelope.Get("error").IsObject() {
			return false
		}
		for _, path := range []string{"error.type", "error.code", "error.details.0.reason"} {
			switch strings.ToLower(strings.TrimSpace(envelope.Get(path).String())) {
			case "overloaded_error", "server_is_overloaded", "slow_down", "model_capacity_exhausted", "model_capacity_exceeded", "capacity_exceeded":
				return true
			}
		}
		return isOpenAICapacityShedMessage(envelope.Get("error.message").String())
	default:
		// Includes 2xx, request/proxy timeouts, generic 502, and proxy 52x.
		return false
	}
}

func hasUpstreamInferenceEvidence(value gjson.Result) bool {
	if !value.IsObject() && !value.IsArray() {
		return false
	}
	found := false
	value.ForEach(func(key, child gjson.Result) bool {
		switch key.String() {
		case "usage", "output", "response", "id", "response_id", "completion_id", "task_id", "job_id", "input_tokens", "output_tokens", "total_tokens", "prompt_tokens", "completion_tokens", "choices":
			found = true
		}
		if key.String() == "type" && strings.HasPrefix(child.String(), "response.") {
			found = true
		}
		if !found {
			found = hasUpstreamInferenceEvidence(child)
		}
		return !found
	})
	return found
}

// markUpstreamHTTPRejection is used at raw HTTP error boundaries, never inside
// the common constructors that also accept semantic stream errors.
func markUpstreamHTTPRejection(err error) error {
	var failover *UpstreamFailoverError
	if errors.As(err, &failover) && failover != nil {
		failover.RejectedBeforeProcessing = upstreamHTTPRejectedBeforeProcessing(failover.StatusCode, failover.ResponseBody)
	}
	return err
}
