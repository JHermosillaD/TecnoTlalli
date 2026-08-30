import json

log_path = "/home/jhermosilla/.gemini/antigravity/brain/5d3ae668-90b7-4f35-bf91-e45b679304a9/.system_generated/logs/transcript_full.jsonl"

content = ""
# get step 777 content
with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        if data.get('step_index') == 777 and data.get('type') == 'VIEW_FILE':
            c = data.get('content', '')
            marker = "The following code has been modified to include a line number before every line, in the format: <line_number>: <original_line>. Please note that any changes targeting the original code should remove the line number, colon, and leading space.\n"
            if marker in c:
                code_with_lines = c.split(marker)[1]
                end_marker = "\nThe above content shows the entire, complete file contents of the requested file.\n"
                if end_marker in code_with_lines:
                    code_with_lines = code_with_lines.split(end_marker)[0]
                import re
                cleaned_code = ""
                for l in code_with_lines.split('\n'):
                    cleaned_code += re.sub(r'^\d+: ', '', l) + "\n"
                content = cleaned_code
            break

def apply_replacement(current_content, target, replacement, step):
    target = target.replace('\r\n', '\n')
    replacement = replacement.replace('\r\n', '\n')
    if target in current_content:
        return current_content.replace(target, replacement)
    
    # try ignoring trailing spaces on each line
    def normalize(s):
        return '\n'.join(line.rstrip() for line in s.split('\n'))
    
    norm_target = normalize(target)
    norm_content = normalize(current_content)
    
    if norm_target in norm_content:
        # We found it in the normalized version, but we need to replace in the original.
        # This is tricky. Let's just return a failure for now and see how many fail.
        print(f"Target found only after normalization at step {step}")
    
    print(f"Target NOT found at step {step}. Target:\n---{target}---\n")
    return current_content

with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        step = data.get('step_index')
        if step <= 777:
            continue
        if step > 1068:
            break
            
        if data.get('type') == 'PLANNER_RESPONSE':
            tool_calls = data.get('tool_calls', [])
            for call in tool_calls:
                args = call.get('args', {})
                if 'page.tsx' in args.get('TargetFile', ''):
                    name = call.get('name')
                    if name == 'write_to_file':
                        content = args.get('CodeContent', '').replace('\r\n', '\n')
                    elif name == 'replace_file_content':
                        target = args.get('TargetContent', '')
                        replacement = args.get('ReplacementContent', '')
                        content = apply_replacement(content, target, replacement, step)
                    elif name == 'multi_replace_file_content':
                        chunks = args.get('ReplacementChunks', [])
                        if isinstance(chunks, str):
                            import ast
                            try:
                                chunks = json.loads(chunks)
                            except:
                                chunks = ast.literal_eval(chunks)
                        for chunk in chunks:
                            target = chunk.get('TargetContent', '')
                            replacement = chunk.get('ReplacementContent', '')
                            content = apply_replacement(content, target, replacement, step)

with open("/home/jhermosilla/Projects/TecnoTlalli/frontend/src/app/page.tsx.reconstructed", 'w') as out:
    out.write(content)
print("Smart Reconstruction done!")
