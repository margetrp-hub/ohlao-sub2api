package apicompat

import (
	"strconv"
	"strings"
)

// RenameDuplicateResponsesCallIDs deterministically suffix-renames 2nd+ repeated
// tool call_ids (and their FIFO-paired outputs) inside a Responses API `input`
// array so strict upstreams (e.g. DeepSeek native /v1/responses) never reject
// migrated sessions with 400 "Duplicate value for 'tool_call_id'".
//
// When no duplicate call_id exists, it returns (input, false) with zero edits
// so prompt/KV-cache prefixes remain 100% byte-identical.
func RenameDuplicateResponsesCallIDs(input any) (any, bool) {
	items, ok := input.([]any)
	if !ok || len(items) <= 1 {
		return input, false
	}

	type trackedRef struct {
		path   []int // path indices into root items (len 1 = top-level item, len > 1 = nested content item)
		item   map[string]any
		callID string
		itemID string
		slot   string // "call" or "output"
	}

	var hits []trackedRef
	var collect func(arr []any, prefix []int)
	collect = func(arr []any, prefix []int) {
		for idx, raw := range arr {
			curPath := append(append([]int(nil), prefix...), idx)
			if nestedArr, ok := raw.([]any); ok {
				collect(nestedArr, curPath)
				continue
			}
			m, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			itemType, _ := m["type"].(string)
			kind := strings.TrimSpace(itemType)
			if kind != "" && kind != "message" && kind != "reasoning" {
				callID := ""
				if v, ok := m["call_id"].(string); ok {
					callID = strings.TrimSpace(v)
				}
				itemID := ""
				if v, ok := m["id"].(string); ok {
					itemID = strings.TrimSpace(v)
				}
				if callID == "" && strings.HasPrefix(itemID, "call_") {
					callID = itemID
				}
				if callID != "" {
					slot := "call"
					if strings.Contains(kind, "output") {
						slot = "output"
					}
					hits = append(hits, trackedRef{
						path:   curPath,
						item:   m,
						callID: callID,
						itemID: itemID,
						slot:   slot,
					})
				}
			}
			if contentArr, ok := m["content"].([]any); ok {
				collect(contentArr, curPath)
			}
		}
	}
	collect(items, nil)
	if len(hits) <= 1 {
		return input, false
	}

	type callGroup struct {
		indices   []int
		callCount int
		outCount  int
	}
	groups := make(map[string]*callGroup, len(hits))
	order := make([]string, 0, len(hits))
	hasDup := false
	for idx, hit := range hits {
		g := groups[hit.callID]
		if g == nil {
			g = &callGroup{}
			groups[hit.callID] = g
			order = append(order, hit.callID)
		}
		g.indices = append(g.indices, idx)
		if hit.slot == "output" {
			g.outCount++
			if g.outCount > 1 {
				hasDup = true
			}
		} else {
			g.callCount++
			if g.callCount > 1 {
				hasDup = true
			}
		}
	}
	if !hasDup {
		return input, false
	}

	usedIDs := make(map[string]struct{}, len(hits)*2)
	for _, hit := range hits {
		usedIDs[hit.callID] = struct{}{}
		if hit.itemID != "" {
			usedIDs[hit.itemID] = struct{}{}
		}
	}

	renames := make(map[int]string)
	for _, origID := range order {
		g := groups[origID]
		if g.callCount <= 1 && g.outCount <= 1 {
			continue
		}
		firstUsed := false
		suffix := 2
		allocID := func() string {
			if !firstUsed {
				firstUsed = true
				return origID
			}
			for {
				candidate := origID + "_dup" + strconv.Itoa(suffix)
				suffix++
				if _, exists := usedIDs[candidate]; !exists {
					usedIDs[candidate] = struct{}{}
					return candidate
				}
			}
		}
		pendingCalls := make([]string, 0, g.callCount)
		for _, hitIdx := range g.indices {
			var assigned string
			if hits[hitIdx].slot == "output" {
				if len(pendingCalls) > 0 {
					assigned = pendingCalls[0]
					pendingCalls = pendingCalls[1:]
				} else {
					assigned = allocID()
				}
			} else {
				assigned = allocID()
				pendingCalls = append(pendingCalls, assigned)
			}
			if assigned != origID {
				renames[hitIdx] = assigned
			}
		}
	}
	if len(renames) == 0 {
		return input, false
	}

	// Copy-on-write clone only along renamed paths so caller maps/slices remain untouched.
	out := make([]any, len(items))
	copy(out, items)

	var applyAt func(slice []any, path []int, origID, newID string) []any
	applyAt = func(slice []any, path []int, origID, newID string) []any {
		idx := path[0]
		if len(path) == 1 {
			origMap, ok := slice[idx].(map[string]any)
			if !ok {
				return slice
			}
			cloned := make(map[string]any, len(origMap))
			for k, v := range origMap {
				cloned[k] = v
			}
			if _, hasCallID := cloned["call_id"]; hasCallID {
				cloned["call_id"] = newID
			}
			if idStr, hasID := cloned["id"].(string); hasID && strings.TrimSpace(idStr) == origID {
				cloned["id"] = newID
			}
			slice[idx] = cloned
			return slice
		}
		switch node := slice[idx].(type) {
		case []any:
			sub := make([]any, len(node))
			copy(sub, node)
			slice[idx] = applyAt(sub, path[1:], origID, newID)
		case map[string]any:
			cloned := make(map[string]any, len(node))
			for k, v := range node {
				cloned[k] = v
			}
			if contentArr, ok := cloned["content"].([]any); ok {
				sub := make([]any, len(contentArr))
				copy(sub, contentArr)
				cloned["content"] = applyAt(sub, path[1:], origID, newID)
			}
			slice[idx] = cloned
		}
		return slice
	}

	for hitIdx, newID := range renames {
		hit := hits[hitIdx]
		out = applyAt(out, hit.path, hit.callID, newID)
	}
	return out, true
}
