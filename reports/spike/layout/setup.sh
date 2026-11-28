#!/bin/sh
# PLAN-M0 의 폴더 구조를 처음부터 끝까지 한 번 돌려 본다
set -e
S="<scratchpad>"
ORIG=~/netweave-typescript/netweave
X=$S/x2
rm -rf $X/repo $X/consumer && mkdir -p $X/repo/packages/netweave && cd $X/repo
git init -q -b main && printf '* text=auto eol=lf\n' > .gitattributes
git config user.name x && git config user.email x@example.invalid
cp $ORIG/rokit.toml .

echo "== 1. vendoring (git archive)"
git -C $ORIG archive d9f6185 src tests LICENSE | tar -x -C packages/netweave
ls packages/netweave

echo "== 2. 작업 트리의 tree 해시 (커밋 없이, 임시 index)"
export GIT_INDEX_FILE=$X/tmp.index; rm -f $GIT_INDEX_FILE
git add packages/netweave/src packages/netweave/tests 2>/dev/null
echo "src   $(git write-tree --prefix=packages/netweave/src/)   (원본 $(git -C $ORIG rev-parse d9f6185:src))"
echo "tests $(git write-tree --prefix=packages/netweave/tests/)   (원본 $(git -C $ORIG rev-parse d9f6185:tests))"
echo "-- 한 글자 바꾸면"
printf '\n' >> packages/netweave/src/netweave.luau; git add packages/netweave/src 2>/dev/null
echo "src   $(git write-tree --prefix=packages/netweave/src/)"
unset GIT_INDEX_FILE; rm -f $X/tmp.index
git -C $ORIG archive d9f6185 src | tar -x -C packages/netweave

echo "== 3. 원본 런타임 테스트를 사본에서"
ok=0; n=0
for f in packages/netweave/tests/*_runtime.luau; do
  b=$(basename $f .luau); [ $b = roblox_runtime ] && continue
  n=$((n+1)); if lune run packages/netweave/tests/$b > $X/rt.log 2>&1; then ok=$((ok+1)); else echo "FAIL $b"; tail -3 $X/rt.log; fi
done; echo "$ok/$n"

echo "== 4. 패키지"
cp $S/w1/pkg/netweave/index.d.ts packages/netweave/index.d.ts
cat > packages/netweave/package.json <<'J'
{ "name": "@rbxts/netweave", "version": "0.1.0", "private": true, "license": "MIT", "main": "src/netweave.luau", "types": "index.d.ts", "files": ["src", "index.d.ts", "LICENSE"] }
J
cd packages/netweave && npm pack --silent --pack-destination $X > $X/pack.log 2>&1; cat $X/pack.log
tar tzf $X/rbxts-netweave-0.1.0.tgz | sed 's#package/##' | awk -F/ '{print (NF>1?$1"/":$1)}' | sort | uniq -c

echo "== 5. 소비자"
mkdir -p $X/consumer/src/server $X/consumer/src/shared $X/consumer/src/client && cd $X/consumer
cp $S/w1/default.project.json .
printf '{"name":"c","version":"0.0.0","private":true}' > package.json
npm install --ignore-scripts --silent --no-audit --no-fund roblox-ts@3.0.0 @rbxts/types@1.0.963 @rbxts/compiler-types@3.0.0-types.0 $X/rbxts-netweave-0.1.0.tgz 2>&1 | tail -3
ls node_modules/@rbxts
