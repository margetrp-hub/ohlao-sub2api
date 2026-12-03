package service

import (
	"context"
	"errors"
	"testing"
	"time"

	coderws "github.com/coder/websocket"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestPassthroughPartialSecondTurnKeepsOwnUsageAndPricing(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	upstream := newStagedPassthroughConn()
	cfg := passthroughLifecycleConfig()
	svc := newPassthroughLifecycleService(cfg, upstream)
	svc.settingService = NewSettingService(&openAIFastPolicyRepoStub{values: map[string]string{}}, cfg)
	type callback struct {
		turn   int
		result *OpenAIForwardResult
		err    error
	}
	callbacks := make(chan callback, 4)
	server, finished := startPassthroughLifecycleServerWithHooks(t, ctx, svc, passthroughLifecycleAccount(), func(*gin.Context) *OpenAIWSIngressHooks {
		return &OpenAIWSIngressHooks{AfterTurn: func(turn int, result *OpenAIForwardResult, err error) { callbacks <- callback{turn, result, err} }}
	})
	defer server.Close()
	client := dialPassthroughLifecycleClient(t, server)
	defer func() { _ = client.CloseNow() }()
	firstRequest := requirePassthroughUpstreamWrite(t, upstream, time.Second)
	firstModel := gjson.GetBytes(firstRequest, "model").String()
	upstream.Send(`{"type":"response.completed","response":{"id":"resp_settled","model":"gpt-5.1","usage":{"input_tokens":100,"output_tokens":20}}}`)
	_, err := readPassthroughLifecycleFrame(t, client, time.Second)
	require.NoError(t, err)
	first := <-callbacks
	require.Equal(t, 1, first.turn)
	require.NoError(t, first.err)
	require.Equal(t, OpenAIUsage{InputTokens: 100, OutputTokens: 20}, first.result.Usage)
	require.Equal(t, firstModel, first.result.Model)
	require.Nil(t, first.result.ServiceTier)

	require.NoError(t, client.Write(ctx, coderws.MessageText, []byte(`{"type":"response.create","model":"gpt-5.5","stream":true,"service_tier":"fast","reasoning":{"effort":"high"}}`)))
	secondRequest := requirePassthroughUpstreamWrite(t, upstream, time.Second)
	require.Equal(t, "priority", gjson.GetBytes(secondRequest, "service_tier").String())
	upstream.Send(`{"type":"response.output_text.delta","response_id":"resp_partial_second","delta":"hello"}`)
	upstream.Send(`{"type":"response.in_progress","response":{"id":"resp_partial_second","model":"gpt-5.5","usage":{"input_tokens":9,"output_tokens":4}}}`)
	for range 2 {
		_, err = readPassthroughLifecycleFrame(t, client, time.Second)
		require.NoError(t, err)
	}
	resetErr := errors.New("supplier reset after second-turn usage")
	upstream.Fail(resetErr)
	_, err = readPassthroughLifecycleFrame(t, client, 3*time.Second)
	require.Error(t, err)
	select {
	case err := <-finished:
		_ = err
	case <-ctx.Done():
		t.Fatal("gateway failed to finish")
	}
	require.Len(t, callbacks, 1, "only the unfinished second turn remains to settle")
	second := <-callbacks
	require.Equal(t, 2, second.turn)
	require.ErrorIs(t, second.err, resetErr)
	require.NotNil(t, second.result)
	require.Equal(t, "resp_partial_second", second.result.RequestID)
	require.Equal(t, OpenAIUsage{InputTokens: 9, OutputTokens: 4}, second.result.Usage)
	require.Equal(t, "gpt-5.5", second.result.Model)
	require.Equal(t, "gpt-5.5", second.result.UpstreamResponseModel)
	require.Equal(t, "priority", *second.result.ServiceTier)
	require.Equal(t, "high", *second.result.ReasoningEffort)
	require.Equal(t, OpenAIUsage{InputTokens: 100, OutputTokens: 20}, first.result.Usage, "the first submitted snapshot must remain immutable")
	require.Empty(t, upstream.writes, "an interrupted second turn may not replay the first request")
}

func TestOpenAIWSPassthroughPartialTurnPreservesImageInputUsage(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		name  string
		event string
	}{
		{"explicit_image_input", `{"type":"response.in_progress","response":{"id":"resp_partial_image","usage":{"input_tokens":0,"output_tokens":0,"input_tokens_details":{"image_tokens":7}},"tool_usage":{"image_gen":{"input_tokens_details":{"image_tokens":900}}}}}`},
		{"hosted_tool_image_input", `{"type":"response.in_progress","response":{"id":"resp_partial_image","usage":{"input_tokens":0,"output_tokens":0},"tool_usage":{"image_gen":{"input_tokens_details":{"image_tokens":7}}}}}`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
			defer cancel()
			upstream := newStagedPassthroughConn()
			cfg := passthroughLifecycleConfig()
			svc := newPassthroughLifecycleService(cfg, upstream)
			type callback struct {
				result *OpenAIForwardResult
				err    error
			}
			callbacks := make(chan callback, 4)
			server, finished := startPassthroughLifecycleServerWithHooks(t, ctx, svc, passthroughLifecycleAccount(), func(*gin.Context) *OpenAIWSIngressHooks {
				return &OpenAIWSIngressHooks{AfterTurn: func(_ int, result *OpenAIForwardResult, err error) { callbacks <- callback{result, err} }}
			})
			defer server.Close()
			client := dialPassthroughLifecycleClient(t, server)
			defer func() { _ = client.CloseNow() }()
			requirePassthroughUpstreamWrite(t, upstream, time.Second)
			upstream.Send(tc.event)
			_, err := readPassthroughLifecycleFrame(t, client, time.Second)
			require.NoError(t, err)
			resetErr := errors.New("supplier reset after image input usage")
			upstream.Fail(resetErr)
			_, err = readPassthroughLifecycleFrame(t, client, 3*time.Second)
			require.Error(t, err)
			select {
			case err := <-finished:
				_ = err
			case <-ctx.Done():
				t.Fatal("gateway failed to finish")
			}
			require.Len(t, callbacks, 1, "an unfinished image turn must be submitted exactly once")
			partial := <-callbacks
			require.ErrorIs(t, partial.err, resetErr)
			require.NotNil(t, partial.result)
			require.Equal(t, "resp_partial_image", partial.result.RequestID)
			require.Equal(t, OpenAIUsage{ImageInputTokens: 7}, partial.result.Usage)
			require.True(t, partial.result.HasObservedUsage(), "observed image input alone must survive partial settlement")
			require.Empty(t, upstream.writes, "an interrupted image turn must not replay")
		})
	}
}
