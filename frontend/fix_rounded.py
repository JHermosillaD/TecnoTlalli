import re

file_path = "/home/jhermosilla/Projects/TecnoTlalli/frontend/src/app/page.tsx"
with open(file_path, "r") as f:
    content = f.read()

# Replace rounded-md, rounded-lg, rounded-xl, rounded-2xl with rounded-sm
new_content = re.sub(r'\brounded-(md|lg|xl|2xl)\b', 'rounded-sm', content)

with open(file_path, "w") as f:
    f.write(new_content)
    
print("Updated rounded borders to rounded-sm")
