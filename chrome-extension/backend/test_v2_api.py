import requests

BASE = "http://localhost:8002"

# 1. Insert sample data
for domain in ["news.ycombinator.com", "github.com"]:
    r = requests.post(f"{BASE}/api/collect", json={
        "type": "text", "text": f"테스트 {domain}",
        "category": "일반", "url": f"https://{domain}/page/1",
    })
    assert r.status_code == 200, f"collect failed: {r.text}"

# 2. /api/sites
r = requests.get(f"{BASE}/api/sites")
assert r.status_code == 200
data = r.json()
assert data["total_sites"] >= 2, f"expected >= 2 sites, got {data['total_sites']}"
print(f"✅ /api/sites: {data['total_sites']} sites")

# 3. /api/sites/{domain}/items
r = requests.get(f"{BASE}/api/sites/github.com/items")
assert r.status_code == 200
data = r.json()
assert data["total"] >= 1, f"expected >= 1 items, got {data['total']}"
print(f"✅ /api/sites/github.com/items: {data['total']} items")

# 4. /api/sites/{domain}/export
r = requests.get(f"{BASE}/api/sites/github.com/export")
assert r.status_code == 200
assert "text/csv" in r.headers["Content-Type"]
print("✅ /api/sites/github.com/export: CSV OK")

# 5. /api/stats
r = requests.get(f"{BASE}/api/stats")
assert r.status_code == 200
print(f"✅ /api/stats: total={r.json()['total']}")

# 6. /api/items
r = requests.get(f"{BASE}/api/items")
assert r.status_code == 200
print(f"✅ /api/items: {len(r.json())} items")

print("\n🎉 모든 API 테스트 통과")
