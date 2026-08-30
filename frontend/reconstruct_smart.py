import json

log_path = "/home/jhermosilla/.gemini/antigravity/brain/5d3ae668-90b7-4f35-bf91-e45b679304a9/.system_generated/logs/transcript_full.jsonl"
content = ""

# Track the last tool calls to match with responses
pending_calls = {}

with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        step = data.get('step_index')
        if step > 1055:  # 1:50 AM is ~1047-1055
            break
            
        if data.get('type') == 'PLANNER_RESPONSE':
            tool_calls = data.get('tool_calls', [])
            for call in tool_calls:
                # We need to link this call to its execution response.
                # However, transcript_full.jsonl doesn't easily link call to response by ID in a simple way if they aren't uniquely identified.
                # Wait, transcript_full.jsonl might have `TOOL_RESPONSE` with `name` or `output`.
                pass
