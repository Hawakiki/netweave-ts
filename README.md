# netweave-typescript

netweave(Luau)를 roblox-ts 에서 쓰기 위한 패키지 `@rbxts/netweave` 의 개발 저장소. 계획과 결정은
`docs/milestone/` 에 있다.

## 설치

필요한 것: Node(24 에서 확인), PowerShell 7(`pwsh`), git, [rokit](https://github.com/rojo-rbx/rokit).

```sh
npm ci                                   # roblox-ts, @rbxts/types (버전 고정)
rokit install                            # rojo, lune, stylua, luau-lsp (rokit.toml)
lune setup                               # lune 의 타입, .luaurc 가 가리킨다
git config core.hooksPath scripts/hooks  # 커밋 전에 검사 전체
```

luau-lsp 검사에는 Roblox 전역 타입 `globalTypes.d.luau` 가 필요하다. 기본 경로가 없으면
`NETWEAVE_GLOBAL_TYPES` 환경 변수로 위치를 준다.

## 검사

```sh
pwsh scripts/check.ps1               # 전부
pwsh scripts/check.ps1 -Only studio  # 이름에 studio 가 들어간 단계와 그 앞 단계
pwsh scripts/check.ps1 -Show         # 통과한 단계의 출력도
pwsh scripts/check.ps1 -Serial       # 한 번에 한 단계씩, 선언 순서로(단계 하나를 따로 볼 때)
pwsh scripts/check.ps1 -Jobs 4       # 동시에 최대 4단계(기본: 논리 프로세서 수)
```

종료 코드는 실패한 단계 수다. 앞 단계가 실패하면 그 산출물을 읽는 단계는 실행하지 않고 실패한다. 단계별 명령은
`tools/*.mjs` 머리 주석에 있다.

단계는 동시에 돌고, 순서를 정하는 것은 `Add-Step` 의 세 번째 인자(읽는 산출물을 만드는 단계)뿐이다. 출력은 선언 순서로
나온다. 단계를 더할 때는 읽는 것을 모두 적고, 다른 단계와 같은 경로에 쓰지 않는다. `tools/check-transformer.mjs` 의 빌드는
각자 `tests/transformer/out/<빌드>` 와 루트의 `tsconfig.transformer.<빌드>.json`(gitignore)을 쓰고, 자기 단계의 `makes` 밖에
쓰면 실패한다.

transformer(`packages/netweave-transformer`)는 `transformer-build` 단계가 루트의 tsc 로 `out/` 에 빌드한다. 따로 빌드할
때는 `node tools/check-transformer.mjs build`. 시험 픽스처는 `tests/transformer/src/`, 기대 진단은 해당 줄 끝의
`// expect: TS2322` 같은 주석이다.

빌드 진단은 `// expect: netweave <메시지 일부>`, 경고는 `// warn: netweave <메시지 일부>` 로 쓴다(표시 없는 줄에 진단이 나오면
실패). `macros.d.ts` 에 매크로를 더하면 transformer 의 `MACROS` 에도 더해야 한다(`transformer-contract` 가 양쪽을 맞춘다).

프로그램 전체를 보는 규칙(선언 위치, configure 순서, unreliable 크기, 안 쓰는 채널)의 픽스처는 `declared`, `limits`,
`unused` 다. `wire` 는 루프백으로 재생하는 게임이고, 단언 수는 `tools/check-transformer.mjs` 의 `playWire` 에 있다. 시험 빌드는
`rbxtsc --rojo` 로 프로젝트 파일을 주므로 plugin 항목에도 `"rojo"` 로 같은 파일을 준다(transformer 는 `--rojo` 를 전달받지 못한다).

핸들러 데코레이터(`@listen`, `@handle`, PLAN-M2)의 픽스처는 `bound`(데코레이터로 쓴 `decorated.ts` 와 손으로 쓴 `hand.ts` 의 Luau 가
같아야 한다. 결합 수는 `tools/check-transformer.mjs` 의 `ATTACHED`), `unbound`(거부), `heard`(N3·H5 경고), `handlers`(재생하는 게임)다.
데코레이터를 쓰는 빌드는 `rbxtscDecorated` 가 그 빌드의 옵션에만 `experimentalDecorators` 를 넣는다. 데코레이터의 타입 가드는
`macros.d.ts` 에 있고, `tools/mutate-types.mjs` 의 `macros: true` 변이가 푼다.

transformer 의 크기 계산(`src/sizes.ts`)은 원본 `codec/Ir.luau` 를 한 번 더 쓴 것이다. `transformer-sizes` 가 두 소비자와 `wire`
의 재생이 남긴 `signature.txt` 와 채널마다 맞추므로, 원본을 올리거나 스키마 종류를 더하면 이 단계가 알려 준다. 새 모양은
`tests/transformer/src/wire/shared/net.ts` 의 `shapes` 에 채널로 더한다.

```sh
pwsh scripts/check.ps1 -Only transformer-race   # S3 경쟁 재현(T6): transformer 있으면 통과, 없으면 실패
lune run tools/place <place.rbxl> <expected.json> <signature.txt> --race   # 지는 순서로 재생
lune run tools/place <place.rbxl> <expected.json> <signature.txt> --log    # 통과해도 게임이 찍은 줄을 보임
pwsh scripts/check.ps1 -Only transformer-watch  # 실제 rbxtsc -w: 선언 모듈을 더하고 경고를 확인
node tools/build-time.mjs                       # 빌드 시간 기록(500·2000 채널, 검사 묶음 밖, 약 5분)
```

`tools/build-time.mjs` 는 `pack` 과 `transformer-build` 의 산출물이 있어야 하고, 게임을 `tests/transformer/out/perf` 에 만든다.
측정값은 `docs/milestone/PLAN-M1.md` §6 Phase 4 와 §10 에 적는다.

```sh
pwsh scripts/check.ps1 -Only transformer      # transformer 빌드와 시험(pack 포함)
pwsh scripts/check.ps1 -Only consumer-macro   # 매크로 소비자(tests/consumer-macro)
```

매크로 소비자는 `tests/consumer` 의 게임과 단언을 그대로 쓰고 `tests/consumer-macro/src` 의 파일만 바꿔 끼운다. 파일을
더하면 `tsconfig.consumer-macro.json` 의 `exclude` 와 `tests/consumer-macro/default.project.json` 의 배치에도 더한다
(`consumer-macro-compile` 이 셋을 맞춘다). transformer 는 pack 해서 `node_modules/rbxts-transformer-netweave` 에 설치한
이름으로 부른다. 스키마를 `types.*` 로 직접 쓰는 곳은 `tools/consumer.mjs` 의 `HAND` 에 적힌 것만 허용된다. 게임이 일부러
어기는 두 규칙(함수 안의 선언, 한도를 넘는 unreliable 채널)은 런타임의 거부를 보려는 것이라, transformer 가 읽지 못하는 꼴
(`nw["namespace"]`, `unreliable: unread(true)`)로 쓴다.

## 원본 사본

`packages/netweave/{src,tests,LICENSE}` 는 netweave 한 커밋에 `packages/netweave/patches/` 를 이름 순으로 적용한
것이다. 직접 고치지 않는다(`vendor` 단계가 막는다).

```sh
node tools/vendor.mjs --from <netweave clone> --commit <커밋>   # 반입(패치 적용, PIN.json 갱신)
node tools/vendor.mjs --verify                                  # 사본 = 원본 + 패치인지
```

패치 추가: 사본을 고친 뒤 `git diff --relative=packages/netweave > packages/netweave/patches/NNNN-이름.patch`
(맨 위에 이유 한 단락), `git checkout` 으로 사본을 되돌리고 다시 반입한다. 원본을 올릴 때 패치가 안 맞으면
반입이 멈춘다. 고쳐 쓰거나, 원본이 이미 고쳤으면 지운다.

## Studio 확인

`pwsh scripts/check.ps1 -Only studio` 가 세 place 를 만들고 루프백으로 먼저 돌린다.

M0(S2, S3), transformer 없이 빌드한 place:

1. Studio 에서 `tests/studio/studio.rbxl` 을 연다.
2. Test → Clients and Servers, 플레이어 2명으로 시작한다.
3. Server 창 Output 의 `[STUDIO]` 줄을 확인한다. 마지막 줄이 `RESULT PASS` 면 통과다.

M1(M1-S1), 스키마를 매크로로 쓰고 transformer 로 빌드한 place(`tests/studio-macro`). 설정 모듈과 선언 모듈 하나는 어느 파일도
import 하지 않는다:

1. Studio 에서 `tests/studio-macro/studio-macro.rbxl` 을 연다.
2. Test → Clients and Servers, 플레이어 2명으로 시작한다.
3. Server 창 Output 의 `[M1-S1] RESULT PASS: server 9 passed, 0 failed; client 1 18 passed, 0 failed; client 2 18 passed, 0 failed`
   한 줄이 나오면 통과다. `RESULT FAIL` 이면 그 아래 `[M1-S1] … FAILED` 줄이 이유다.

M2(M2-S1), 받는 코드를 전부 `@listen`·`@handle` 메서드로 쓴 place(`tests/studio-handlers`). 서버는 두 클라이언트의 command 가
도착해 기다릴 때까지 핸들러 클래스를 만들지 않는다:

1. Studio 에서 `tests/studio-handlers/studio-handlers.rbxl` 을 연다.
2. Test → Clients and Servers, 플레이어 2명으로 시작한다.
3. Server 창 Output 의 `[M2-S1] RESULT PASS: server 13 passed, 0 failed; client 1 18 passed, 0 failed; client 2 18 passed, 0 failed`
   한 줄이 나오면 통과다. `RESULT FAIL` 이면 그 아래 `[M2-S1] … FAILED` 줄이 이유다.
