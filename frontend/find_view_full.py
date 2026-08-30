import json

log_path = "/home/jhermosilla/.gemini/antigravity/brain/5d3ae668-90b7-4f35-bf91-e45b679304a9/.system_generated/logs/transcript_full.jsonl"
with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        if data.get('type') == 'VIEW_FILE':
            content = data.get('content', '')
            if 'Total Lines' in content and 'page.tsx' in content:
                # check if it shows the whole file
                # "Showing lines 1 to 523"
                lines_shown = [line for line in content.split('\n') if 'Showing lines' in line]
                if lines_shown:
                    print(f"Step {data['step_index']}: {lines_shown[0]}")
