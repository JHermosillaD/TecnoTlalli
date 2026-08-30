import json

log_path = "/home/jhermosilla/.gemini/antigravity/brain/5d3ae668-90b7-4f35-bf91-e45b679304a9/.system_generated/logs/transcript_full.jsonl"
with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        if data.get('type') == 'PLANNER_RESPONSE':
            tool_calls = data.get('tool_calls', [])
            for call in tool_calls:
                if call['name'] in ('replace_file_content', 'multi_replace_file_content', 'write_to_file'):
                    if 'page.tsx' in call['args'].get('TargetFile', ''):
                        print(f"Step {data['step_index']}: {call['name']}")
