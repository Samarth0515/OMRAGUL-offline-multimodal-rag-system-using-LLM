import glob
import re

controllers = glob.glob('backend/**/src/main/java/**/*Controller*.java', recursive=True)
endpoints = []

for c in controllers:
    with open(c, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # Class mapping
    class_map = re.findall(r'@RequestMapping\(\s*(?:value\s*=\s*)?["\']([^"\']+)["\']', content)
    base = class_map[0] if class_map else ''
    service = c.split('backend')[1].split('src')[0].replace('\\', '/').strip('/')
    
    # Match annotations across multiple lines if needed
    pattern = r'@(GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping|RequestMapping)\s*(?:\(\s*(?:(?:value|path)\s*=\s*)?["\']([^"\']*)["\']|\(\s*\))?'
    for m in re.finditer(r'@(GetMapping|PostMapping|PutMapping|DeleteMapping|PatchMapping|RequestMapping)(?:\(([^)]*)\))?', content):
        anno = m.group(1)
        args = m.group(2) or ''
        
        # Determine verb
        if anno == 'GetMapping': verb = 'GET'
        elif anno == 'PostMapping': verb = 'POST'
        elif anno == 'PutMapping': verb = 'PUT'
        elif anno == 'DeleteMapping': verb = 'DELETE'
        elif anno == 'PatchMapping': verb = 'PATCH'
        else: verb = 'ANY'
        
        # Determine path
        path_match = re.search(r'["\']([^"\']*)["\']', args)
        sub_path = path_match.group(1) if path_match else ''
        
        full_path = (base + '/' + sub_path).replace('//', '/').rstrip('/')
        if not full_path:
            full_path = '/'
        endpoints.append((service, verb, full_path, c))

print(f"Total discovered controller endpoints: {len(endpoints)}")
for s, v, p, c in sorted(endpoints, key=lambda x: (x[0], x[2], x[1])):
    print(f"[{s:<20}] {v:<6} {p}")
