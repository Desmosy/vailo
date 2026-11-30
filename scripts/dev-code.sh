#!/bin/sh
# Print the latest sign-in code that local Supabase "sent" (it is caught by Mailpit).
# Usage: scripts/dev-code.sh [email]
id=$(curl -s "http://127.0.0.1:54324/api/v1/search?query=to:${1:-*}&limit=1" | python3 -c 'import sys,json; print(json.load(sys.stdin)["messages"][0]["ID"])')
curl -s "http://127.0.0.1:54324/api/v1/message/$id" | python3 -c 'import sys,json,re; print(re.search(r"\b(\d{6})\b", json.load(sys.stdin)["Text"]).group(1))'
