package domain

// GroupOpenAIUltrafastConfig owns the group's request tier and pricing contract.
// Models are exact outbound model names; account type does not change the policy.
type GroupOpenAIUltrafastConfig struct {
	Enabled       bool     `json:"enabled"`
	Models        []string `json:"models,omitempty"`
	Multiplier    float64  `json:"multiplier,omitempty"`
	NoLongContext bool     `json:"no_long_context,omitempty"`
}
