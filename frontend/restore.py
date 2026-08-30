import json
import re

log_path = "/home/jhermosilla/.gemini/antigravity/brain/5d3ae668-90b7-4f35-bf91-e45b679304a9/.system_generated/logs/transcript_full.jsonl"
target_step = 777

with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        if data.get('step_index') == target_step and data.get('type') == 'VIEW_FILE':
            content = data.get('content', '')
            marker = "The following code has been modified to include a line number before every line, in the format: <line_number>: <original_line>. Please note that any changes targeting the original code should remove the line number, colon, and leading space.\n"
            if marker in content:
                code_with_lines = content.split(marker)[1]
                end_marker = "\nThe above content shows the entire, complete file contents of the requested file.\n"
                if end_marker in code_with_lines:
                    code_with_lines = code_with_lines.split(end_marker)[0]
                
                cleaned_code = ""
                for line in code_with_lines.split('\n'):
                    cleaned_line = re.sub(r'^\d+: ', '', line)
                    cleaned_code += cleaned_line + "\n"
                
                with open("/home/jhermosilla/Projects/TecnoTlalli/frontend/src/app/page.tsx", 'w') as out:
                    out.write(cleaned_code)
                print("Restored successfully from step 777!")
                break

