import json

log_path = "/home/jhermosilla/.gemini/antigravity/brain/5d3ae668-90b7-4f35-bf91-e45b679304a9/.system_generated/logs/transcript_full.jsonl"
content = ""

with open(log_path, 'r') as f:
    for line in f:
        data = json.loads(line)
        step = data.get('step_index')
        if step > 1068:
            break
        
        if data.get('type') == 'PLANNER_RESPONSE':
            tool_calls = data.get('tool_calls', [])
            for call in tool_calls:
                args = call.get('args', {})
                if 'page.tsx' in args.get('TargetFile', ''):
                    name = call.get('name')
                    if name == 'write_to_file':
                        content = args.get('CodeContent', '')
                    elif name == 'replace_file_content':
                        target = args.get('TargetContent', '')
                        replacement = args.get('ReplacementContent', '')
                        if target in content:
                            content = content.replace(target, replacement)
                        else:
                            print(f"Warning: Target not found at step {step}")
                    elif name == 'multi_replace_file_content':
                        chunks = args.get('ReplacementChunks', [])
                        if isinstance(chunks, str):
                            import ast
                            try:
                                chunks = json.loads(chunks)
                            except:
                                try:
                                    chunks = ast.literal_eval(chunks)
                                except:
                                    print(f"Failed to parse chunks at step {step}")
                                    continue
                        for chunk in chunks:
                            target = chunk.get('TargetContent', '')
                            replacement = chunk.get('ReplacementContent', '')
                            if target in content:
                                content = content.replace(target, replacement)
                            else:
                                print(f"Warning: Chunk target not found at step {step}")

with open("/home/jhermosilla/Projects/TecnoTlalli/frontend/src/app/page.tsx", 'w') as out:
    out.write(content)
print("Reconstructed successfully!")
