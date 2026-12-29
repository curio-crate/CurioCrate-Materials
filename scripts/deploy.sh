#!/bin/zsh
# Deploys the teacher site and Studio together, as one Vercel deployment of the project curio-crate-materials
# (materials.curiocrate.org and studio.curiocrate.org; src/proxy.ts sends each host to its own pages).
#
# The code lives in two repos: this one (teacher site + shared core) and curiocrate-studio (Studio's pages and APIs).
# They deploy as one because both need the same secrets, which Vercel stores as "sensitive" and never hands out (so
# they can't be copied to a second project), and Vercel Hobby can't build private org repos from GitHub.
#
# Builds from what's pushed (origin/main of both repos), never from local edits. Refuses to deploy if Studio was synced
# from different shared code than this repo's main (run `npm run core:sync -- ../curiocrate-studio`, commit and push).
# A pending database migration takes a full backup first (vercel.json → db:migrate).
#
# Usage: zsh scripts/deploy.sh [path to curiocrate-studio, default ../curiocrate-studio]
set -eu
M=${0:A:h:h}
S=${1:-$M/../curiocrate-studio}
[ -d "$S/.git" ] || { echo "Studio repo not found at $S"; exit 1; }
git -C "$M" fetch -q origin
git -C "$S" fetch -q origin
D=$(mktemp -d "${TMPDIR:-/tmp}/curiocrate-deploy.XXXX")
trap 'rm -rf "$D"' EXIT

git -C "$M" archive origin/main | tar -x -C "$D"
git -C "$S" archive origin/main src/app/admin src/app/company src/app/api/admin src/app/api/company core.lock | tar -x -C "$D"
echo "teacher site: $(git -C "$M" log origin/main -1 --format='%h %s' | cut -c1-70)"
echo "studio:       $(git -C "$S" log origin/main -1 --format='%h %s' | cut -c1-70)"

# Studio's core.lock must match the shared code being deployed from this repo.
(cd "$D" && node scripts/core-check.mjs) || { echo "Not deploying: Studio's shared code doesn't match this repo's main. Sync it, push Studio, try again."; exit 1; }
rm -f "$D/core.lock"

cd "$D"
npx -y vercel@66.6.0 link --yes --project curio-crate-materials --scope a-3649 >/dev/null 2>&1
rm -f .env.local
npx -y vercel@66.6.0 deploy --prod --yes --scope a-3649 > deploy.log 2>&1 && echo "deploy ok" || { echo "deploy failed:"; tail -5 deploy.log; exit 1; }
U=$(grep -o 'curio-crate-materials-[a-z0-9]*-a-3649.vercel.app' deploy.log | head -1)
perl -e 'alarm 150; exec @ARGV' npx -y vercel@66.6.0 inspect "$U" --logs --scope a-3649 2>&1 | grep -E "db:backup|db:migrate|content:sync|rror" | head -8 || true
