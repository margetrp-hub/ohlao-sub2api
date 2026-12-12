package service

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCodexGPT63AstraCatalog(t *testing.T) {
	const slug = "gpt-6.3-astra"
	want := []string{"low", "medium", "high", "xhigh", "max", "ultra", "persistent"}
	assertAstra := func(t *testing.T, model map[string]any) {
		t.Helper()
		require.Equal(t, []any{"text", "image"}, model["input_modalities"])
		require.Equal(t, true, model["supports_image_detail_original"])
		require.Equal(t, "low", model["default_reasoning_level"])
		require.Equal(t, want, effortsFromManifestModel(t, model))
		require.Equal(t, "xhigh", model["multi_agent_reasoning_effort"])
		require.Equal(t, "v2", model["multi_agent_version"])
		require.EqualValues(t, 272_000, model["context_window"])
		require.EqualValues(t, 872_000, model["max_context_window"])
		require.Equal(t, false, model["use_responses_lite"])
	}
	body, err := BuildCodexModelsManifest([]string{slug, "gpt-6.3-something-else"})
	require.NoError(t, err)
	models := decodeCodexManifestModels(t, body)
	assertAstra(t, models[0])
	require.Equal(t, []string{"none"}, effortsFromManifestModel(t, models[1]))
	require.Equal(t, []any{"text"}, models[1]["input_modalities"])

	account := newCodexModelsAPIKeyTestAccount("https://relay.example/v1")
	account.Credentials["model_mapping"] = map[string]any{"public-coder": slug}
	body, err = buildCodexModelsManifestForAccounts(PlatformOpenAI, []string{"public-coder"}, []Account{*account}, nil, nil, true)
	require.NoError(t, err)
	assertAstra(t, decodeCodexManifestModels(t, body)[0])
	for _, source := range []string{
		`{"models":[{"slug":"public-coder","use_responses_lite":true}]}`,
		`{"data":[{"id":"public-coder","use_responses_lite":true}]}`,
	} {
		response := &OpenAIModelsResponse{Body: convertOpenAIModelListToCodexManifestForAccount([]byte(source), account)}
		require.NoError(t, (&OpenAIGatewayService{}).CompleteAPIKeyCodexModelsManifestForClient(response, account))
		model := decodeCodexManifestModels(t, response.Body)[0]
		assertAstra(t, model)
		require.Equal(t, "public-coder", model["slug"])
		require.Equal(t, "public-coder", model["display_name"])
	}
}

func TestCodexGPT63PartialGroupMetadataNarrowsFallback(t *testing.T) {
	const slug = "gpt-6.3-astra"
	peer := Account{ID: 1, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}
	limited := Account{ID: 2, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}
	reasoning := true
	limited.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: map[string]UpstreamModelMetadata{
		slug: {ID: slug, Reasoning: &reasoning, SupportedReasoningLevels: []string{"high"}, InputModalities: []string{"text"}, ContextWindow: 64_000},
	}})
	for _, accounts := range [][]Account{{limited}, {limited, peer}, {peer, limited}} {
		body, err := buildCodexModelsManifestForAccounts(PlatformOpenAI, []string{slug}, accounts, nil, nil, true)
		require.NoError(t, err)
		model := decodeCodexManifestModels(t, body)[0]
		require.Equal(t, []any{"text"}, model["input_modalities"])
		require.Equal(t, false, model["supports_image_detail_original"])
		require.Equal(t, []string{"high"}, effortsFromManifestModel(t, model))
		require.Equal(t, "high", model["default_reasoning_level"])
		require.EqualValues(t, 64_000, model["context_window"])
		require.EqualValues(t, 64_000, model["max_context_window"])
	}
}

func TestCodexGPT63ReasoningFlagWithoutLevels(t *testing.T) {
	const slug = "gpt-6.3-astra"
	account := newCodexModelsAPIKeyTestAccount("https://relay.example/v1")
	account.Credentials["model_mapping"] = map[string]any{"coder": slug}
	source := []byte(`{"data":[{"id":"coder","reasoning":true,"default_reasoning_level":"high"}]}`)
	response := &OpenAIModelsResponse{Body: source, upstreamSourceBody: source, convertedFromOpenAIModelList: true}
	require.NoError(t, (&OpenAIGatewayService{}).CompleteAPIKeyCodexModelsManifestForClient(response, account))
	model := decodeCodexManifestModels(t, response.Body)[0]
	require.Equal(t, []string{"low", "medium", "high", "xhigh", "max", "ultra", "persistent"}, effortsFromManifestModel(t, model))
	require.Equal(t, "high", model["default_reasoning_level"])

	account.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: map[string]UpstreamModelMetadata{
		slug: {Reasoning: new(true), SupportedReasoningLevels: []string{"medium", "high"}},
	}})
	require.NoError(t, (&OpenAIGatewayService{}).CompleteAPIKeyCodexModelsManifestForClient(response, account))
	model = decodeCodexManifestModels(t, response.Body)[0]
	require.Equal(t, []string{"medium", "high"}, effortsFromManifestModel(t, model))
	require.Equal(t, "high", model["default_reasoning_level"])
}

func TestCodexGPT63PartialGroupReasoning(t *testing.T) {
	const slug = "gpt-6.3-astra"
	account := func(id int64, levels ...string) Account {
		a := Account{ID: id, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}
		a.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: map[string]UpstreamModelMetadata{
			slug: {Reasoning: new(true), SupportedReasoningLevels: levels},
		}})
		return a
	}
	for _, tt := range []struct {
		name     string
		accounts []Account
		want     []string
		def      any
	}{
		{"flag only", []Account{account(1)}, []string{"low", "medium", "high", "xhigh", "max", "ultra", "persistent"}, "low"},
		{"narrow peer", []Account{account(1), account(2, "high")}, []string{"high"}, "high"},
		{"disjoint peers", []Account{account(1, "medium"), account(2, "high")}, []string{}, nil},
	} {
		t.Run(tt.name, func(t *testing.T) {
			body, err := buildCodexModelsManifestForAccounts(PlatformOpenAI, []string{slug}, tt.accounts, nil, nil, true)
			require.NoError(t, err)
			model := decodeCodexManifestModels(t, body)[0]
			require.Equal(t, tt.want, effortsFromManifestModel(t, model))
			require.Equal(t, tt.def, model["default_reasoning_level"])
		})
	}
}

func TestCodexGPT63MissingPeerWindowCannotWidenBounds(t *testing.T) {
	const slug = "gpt-6.3-astra"
	peer := Account{ID: 1, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}
	for _, tt := range []struct{ window, maximum, wantWindow, wantMaximum int64 }{
		{64_000, 128_000, 64_000, 128_000},
		{512_000, 1_000_000, 272_000, 872_000},
		{256_000, 96_000, 96_000, 96_000},
	} {
		limited := Account{ID: 2, Type: AccountTypeAPIKey, Platform: PlatformOpenAI}
		limited.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: map[string]UpstreamModelMetadata{
			slug: {ContextWindow: tt.window, MaxContextWindow: tt.maximum},
		}})
		for _, accounts := range [][]Account{{limited, peer}, {peer, limited}} {
			body, err := buildCodexModelsManifestForAccounts(PlatformOpenAI, []string{slug}, accounts, nil, nil, true)
			require.NoError(t, err)
			model := decodeCodexManifestModels(t, body)[0]
			require.EqualValues(t, tt.wantWindow, model["context_window"])
			require.EqualValues(t, tt.wantMaximum, model["max_context_window"])
		}
	}
}

func TestCodexCatalogLiveListOverridesStaleSnapshot(t *testing.T) {
	account := newCodexModelsAPIKeyTestAccount("https://relay.example/v1")
	reasoning := true
	account.SetUpstreamModelMetadataSnapshot(UpstreamModelMetadataSnapshot{Models: map[string]UpstreamModelMetadata{
		"new-model":     {Reasoning: &reasoning, SupportedReasoningLevels: []string{"low"}, InputModalities: []string{"text"}, ContextWindow: 543_210},
		"gpt-6.3-astra": {Reasoning: &reasoning, SupportedReasoningLevels: []string{"max"}, InputModalities: []string{"text", "image"}},
	}})
	source := []byte(`{"data":[
		{"id":"new-model","supported_reasoning_levels":["medium",{"effort":"high"}],"default_reasoning_level":"high","modalities":{"input":["text","image"]}},
		{"id":"gpt-6.3-astra","reasoning":false,"input_modalities":["text"]}
	]}`)
	response := &OpenAIModelsResponse{Body: source, upstreamSourceBody: source, convertedFromOpenAIModelList: true}
	require.NoError(t, (&OpenAIGatewayService{}).CompleteAPIKeyCodexModelsManifestForClient(response, account))
	models := decodeCodexManifestModels(t, response.Body)
	require.Equal(t, []string{"medium", "high"}, effortsFromManifestModel(t, models[0]))
	require.Equal(t, "high", models[0]["default_reasoning_level"])
	require.Equal(t, []any{"text", "image"}, models[0]["input_modalities"])
	require.EqualValues(t, 543_210, models[0]["context_window"])
	require.Equal(t, []any{"text"}, models[1]["input_modalities"])
	require.Equal(t, false, models[1]["supports_image_detail_original"])
	require.Equal(t, []string{"none"}, effortsFromManifestModel(t, models[1]))
}

func TestCodexGPT63BundledPersistentRequiresCompatibleClient(t *testing.T) {
	body, err := BuildCodexModelsManifest([]string{"gpt-6.3-astra"})
	require.NoError(t, err)
	for _, version := range []string{"0.176.9", "0.177.0", "0.177.1"} {
		response := &OpenAIModelsResponse{Body: body, ETag: CodexModelsManifestETag(body)}
		require.NoError(t, response.PrepareCodexClientResponse(version, ""))
		model := decodeCodexManifestModels(t, response.Body)[0]
		require.Equal(t, "low", model["default_reasoning_level"])
		require.Equal(t, version != "0.176.9", slices.Contains(effortsFromManifestModel(t, model), "persistent"))
		require.Equal(t, CodexModelsManifestETag(response.Body), response.ETag)
	}
}

func TestCodexCatalogPersistentRequiresUpstreamAndClientSupport(t *testing.T) {
	source := []byte(`{"models":[{"slug":"provider-model","default_reasoning_level":"persistent",
		"supported_reasoning_levels":[{"effort":"high","description":"provider description"},{"effort":"persistent"}]}]}`)
	_, metadata, err := extractUpstreamModelCatalog(source, false)
	require.NoError(t, err)
	require.Equal(t, []string{"high", "persistent"}, metadata["provider-model"].SupportedReasoningLevels)
	const upstreamTag = `"advertised"`
	for _, version := range []string{"0.177.0", "0.177.3", "0.178.0"} {
		response := &OpenAIModelsResponse{Body: source, ETag: upstreamTag}
		require.NoError(t, response.PrepareCodexClientResponse(version, ""))
		require.Equal(t, source, response.Body)
		require.Equal(t, upstreamTag, response.ETag)
	}
	for _, version := range []string{"", "bad-version", "0.176.9"} {
		response := &OpenAIModelsResponse{Body: source, ETag: upstreamTag}
		require.NoError(t, response.PrepareCodexClientResponse(version, upstreamTag))
		require.False(t, response.NotModified)
		require.Equal(t, CodexModelsManifestETag(response.Body), response.ETag)
		model := decodeCodexManifestModels(t, response.Body)[0]
		require.Equal(t, "high", model["default_reasoning_level"])
		require.Equal(t, []string{"high"}, effortsFromManifestModel(t, model))
		require.Contains(t, string(response.Body), "provider description")
		revalidation := &OpenAIModelsResponse{Body: source, ETag: upstreamTag}
		require.NoError(t, revalidation.PrepareCodexClientResponse(version, response.ETag))
		require.True(t, revalidation.NotModified)
		require.Empty(t, revalidation.Body)
	}
}
