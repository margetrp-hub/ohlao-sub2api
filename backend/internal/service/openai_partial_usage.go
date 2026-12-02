package service

import "errors"

// HasObservedUsage reports actual usage received from upstream, never an estimate
// from the request or the amount of text delivered to the client.
func (r *OpenAIForwardResult) HasObservedUsage() bool {
	return r != nil && (openAIUsageHasTokens(&r.Usage) || r.ImageCount > 0 || r.SearchCount > 0)
}

// Preserve the error (including cancellation) alongside known usage. A failed
// attempt that may be replayed must not become a separate customer charge.
func openAIResultWithPartialUsage(result *OpenAIForwardResult, err error) (*OpenAIForwardResult, error) {
	if err == nil {
		return result, nil
	}
	var failoverErr *UpstreamFailoverError
	if !result.HasObservedUsage() || errors.As(err, &failoverErr) {
		return nil, err
	}
	return result, err
}
