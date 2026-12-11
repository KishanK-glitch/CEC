Set-Location "D:\Hack\hst01-autonomous-workflow"
git checkout main
git add API_CONTRACT.md
git commit -m "docs: freeze v1 API contract for frontend and backend"
git push origin main
git checkout feat/backend-agents
