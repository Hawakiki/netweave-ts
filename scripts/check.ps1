<#
.SYNOPSIS
	Runs every check, in one command, from anywhere.

.DESCRIPTION
	    pwsh scripts/check.ps1              everything
	    pwsh scripts/check.ps1 -Only fuzz   only steps whose name contains "fuzz"
	    pwsh scripts/check.ps1 -Show        print every step's full output, not only failures
	    pwsh scripts/check.ps1 -Serial      one step at a time, in the order they are declared
	    pwsh scripts/check.ps1 -Jobs 4      at most four steps at a time (default: one per processor)

	Every step runs even after one fails, so one run reports the whole picture; the exit code is the
	number of failed steps. The exception is a step that reads what a failed one was to write: it fails
	without running, so it cannot pass over what an older run left. The same steps run when -Only names
	one that needs them. The shape is netweave's own scripts/check.ps1.

	Steps run at the same time, and what orders them is what they declare to need, nothing else. So a
	step that reads what another writes has to say so, and two steps must not write the same file: a
	build has its own folder and its own tsconfig (tools/check-transformer.mjs). A step starts once
	everything it needs is over, and the results are printed in the order the steps are declared, each
	as soon as every step before it is over. -Serial is the same steps, the same rules and the same
	output with nothing running beside a step, for when one of them has to be watched alone.

	The vendored copy is netweave plus packages/netweave/patches, and the vendor step proves it. Only the
	new solver analyses it, through what requires it, because under the old one it cannot pass (PLAN-M0
	D-12); stylua checks all of it, because a patch has to keep netweave's formatting.
#>
[CmdletBinding()]
param(
	[string] $Only = "",
	[switch] $Show,
	[switch] $Serial,
	[ValidateRange(1, 256)]
	[int] $Jobs = [Environment]::ProcessorCount
)

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root

try {
	$steps = [System.Collections.Generic.List[object]]::new()

	# $needs: the steps whose output this one reads. It starts when they are over, and does not run
	# when one of them failed. They are all it waits for, so one it reads and does not name is a race.
	# $folder: the folder the command runs in, from the root. A step that names a file names it from there.
	function Add-Step([string] $name, [string[]] $command, [string[]] $needs = @(), [string] $folder = "") {
		$known = @($steps | ForEach-Object { $_.Name })
		if ($known -contains $name) { throw "the step $name is declared twice" }
		# A name that is no step would never be over. One at a time, it was only never failed.
		$unknown = @($needs | Where-Object { $known -notcontains $_ })
		if ($unknown.Count -gt 0) { throw "the step $name needs $($unknown -join " and "), which is declared after it or not at all" }
		$steps.Add([pscustomobject]@{ Name = $name; Command = $command; Needs = $needs; Folder = $folder })
	}

	Add-Step "vendor" @("node", "tools/vendor.mjs", "--verify")
	Add-Step "types" @("node", "tools/check-types.mjs")
	Add-Step "types-mutate" @("node", "tools/mutate-types.mjs")

	# Read from the folder, because a hand-kept list drifts. An empty folder is a failure rather than
	# zero steps that all passed.
	$runtime = @(Get-ChildItem "packages/netweave/tests" -Filter "*_runtime.luau" -ErrorAction SilentlyContinue |
		Sort-Object Name |
		Where-Object { $_.BaseName -ne "roblox_runtime" })
	if ($runtime.Count -eq 0) {
		Write-Host "no runtime tests under packages/netweave/tests; import a copy with tools/vendor.mjs" -ForegroundColor Red
		exit 1
	}
	# Each runs where netweave runs it, in the folder that holds `src` and `tests`: editmode_runtime starts
	# itself again by the path tests/editmode_runtime and copies src into .editmode-copies beside it, and
	# removes that when it is over. No other step reads or writes that folder.
	$runtime | ForEach-Object { Add-Step $_.BaseName @("lune", "run", "tests/$($_.BaseName)") @() "packages/netweave" }
	# The vendored copy required in Studio's Edit mode, as a unit test runner does (netweave#15). It reads the
	# copy where it is, and no step writes there.
	Add-Step "edit-mode" @("lune", "run", "tools/edit")

	# The package as it would ship, and a roblox-ts game that plays against it (tools/consumer.mjs).
	Add-Step "pack" @("node", "tools/consumer.mjs", "pack")
	Add-Step "consumer-compile" @("node", "tools/consumer.mjs", "compile") "pack"
	Add-Step "consumer-declarations" @("node", "tools/consumer.mjs", "declarations") "consumer-compile"
	Add-Step "consumer-place" @("node", "tools/consumer.mjs", "place") "consumer-compile"
	Add-Step "consumer-play" @("node", "tools/consumer.mjs", "play") "consumer-place"
	Add-Step "consumer-signature" @("node", "tools/consumer.mjs", "signature") "consumer-play"
	# The place for the Studio checks, played here so that it is known to work before Studio opens it.
	Add-Step "studio-compile" @("node", "tools/consumer.mjs", "studio-compile") "pack"
	Add-Step "studio-place" @("node", "tools/consumer.mjs", "studio-place") "studio-compile"
	Add-Step "studio-play" @("node", "tools/consumer.mjs", "studio-play") "studio-place"
	# The transformer, and roblox-ts with and without it (tools/check-transformer.mjs).
	Add-Step "transformer-build" @("node", "tools/check-transformer.mjs", "build")
	Add-Step "transformer-contract" @("node", "tools/check-transformer.mjs", "contract") "transformer-build"
	Add-Step "transformer-load" @("node", "tools/check-transformer.mjs", "load") @("transformer-build", "pack")
	Add-Step "transformer-originals" @("node", "tools/check-transformer.mjs", "originals") @("transformer-build", "pack")
	Add-Step "transformer-versions" @("node", "tools/check-transformer.mjs", "versions") @("transformer-build", "pack")
	Add-Step "transformer-generated" @("node", "tools/check-transformer.mjs", "generated") @("transformer-build", "pack")
	Add-Step "transformer-refused" @("node", "tools/check-transformer.mjs", "refused") @("transformer-build", "pack")
	# The line the build adds after an error of TypeScript's: a misspelt key, a mishandled handler, a declaration
	# without a key it needs or with a value of the wrong kind (hints.ts).
	Add-Step "transformer-hints" @("node", "tools/check-transformer.mjs", "hints") @("transformer-build", "pack")
	# What takes the whole program to say (PLAN-M1 Phase 3): declarations, limits, channels nothing uses.
	Add-Step "transformer-declared" @("node", "tools/check-transformer.mjs", "declared") @("transformer-build", "pack")
	Add-Step "transformer-limits" @("node", "tools/check-transformer.mjs", "limits") @("transformer-build", "pack")
	# The bound a size error names, against the runtime: a game declared in Luau sends at it and is refused one past it.
	Add-Step "transformer-limits-play" @("node", "tools/check-transformer.mjs", "limits-play") @("transformer-build", "pack")
	# A list or a map whose entries cost nothing on the wire, and a map or a set keyed by what is not a key, which the
	# runtime raises on when the module loads: the build's error for each, and then the same schemas given to the
	# runtime under lune, to hold the build's rules and the runtime's together.
	Add-Step "transformer-costless" @("node", "tools/check-transformer.mjs", "costless") @("transformer-build", "pack")
	Add-Step "transformer-costless-play" @("node", "tools/check-transformer.mjs", "costless-play") @("transformer-build", "pack")
	Add-Step "transformer-unused" @("node", "tools/check-transformer.mjs", "unused") @("transformer-build", "pack")
	Add-Step "transformer-partial" @("node", "tools/check-transformer.mjs", "partial") @("transformer-build", "pack")
	Add-Step "transformer-watch" @("node", "tools/check-transformer.mjs", "watch") @("transformer-build", "pack")
	Add-Step "transformer-macros" @("node", "tools/check-transformer.mjs", "macros") @("transformer-build", "pack")
	Add-Step "transformer-absent-compile" @("node", "tools/check-transformer.mjs", "absent-compile") "pack"
	Add-Step "transformer-absent-place" @("node", "tools/check-transformer.mjs", "absent-place") "transformer-absent-compile"
	Add-Step "transformer-absent-play" @("node", "tools/check-transformer.mjs", "absent-play") "transformer-absent-place"
	# A game whose settings and one of whose declarations only the transformer loads, played.
	Add-Step "transformer-wire-compile" @("node", "tools/check-transformer.mjs", "wire-compile") @("transformer-build", "pack")
	Add-Step "transformer-wire-place" @("node", "tools/check-transformer.mjs", "wire-place") "transformer-wire-compile"
	Add-Step "transformer-wire-play" @("node", "tools/check-transformer.mjs", "wire-play") "transformer-wire-place"
	# tests/studio in the script order that loses the race of PLAN-M0 S3: with the transformer, and without (T6).
	Add-Step "transformer-race-compile" @("node", "tools/check-transformer.mjs", "race-compile") @("transformer-build", "pack")
	Add-Step "transformer-race-place" @("node", "tools/check-transformer.mjs", "race-place") "transformer-race-compile"
	Add-Step "transformer-race-play" @("node", "tools/check-transformer.mjs", "race-play") "transformer-race-place"
	Add-Step "transformer-race-bare" @("node", "tools/check-transformer.mjs", "race-bare") "studio-place"
	# The consumer game again, its schemas written as types and the transformer installed by name (PLAN-M1 T5).
	Add-Step "consumer-macro-pack" @("node", "tools/consumer.mjs", "macro-pack") "transformer-build"
	Add-Step "consumer-macro-hand" @("node", "tools/consumer.mjs", "macro-hand")
	Add-Step "consumer-macro-compile" @("node", "tools/consumer.mjs", "macro-compile") @("pack", "consumer-macro-pack")
	Add-Step "consumer-macro-place" @("node", "tools/consumer.mjs", "macro-place") "consumer-macro-compile"
	Add-Step "consumer-macro-play" @("node", "tools/consumer.mjs", "macro-play") "consumer-macro-place"
	Add-Step "consumer-macro-signature" @("node", "tools/consumer.mjs", "macro-signature") "consumer-macro-play"
	# The place for the Studio check of PLAN-M1 (M1-S1), played here in both orders before Studio opens it,
	# and the same sources built without the transformer, which have to fail.
	Add-Step "studio-macro-compile" @("node", "tools/consumer.mjs", "studio-macro-compile") @("pack", "consumer-macro-pack")
	Add-Step "studio-macro-place" @("node", "tools/consumer.mjs", "studio-macro-place") "studio-macro-compile"
	Add-Step "studio-macro-play" @("node", "tools/consumer.mjs", "studio-macro-play") "studio-macro-place"
	Add-Step "studio-macro-race" @("node", "tools/consumer.mjs", "studio-macro-race") "studio-macro-place"
	Add-Step "studio-macro-bare" @("node", "tools/check-transformer.mjs", "studio-macro-bare") "pack"
	# Handlers written under @listen and @handle (PLAN-M2): the Luau they compile to against the same classes by
	# hand, what the build refuses and warns of, a game that plays, and the same game without the transformer.
	Add-Step "transformer-handlers-bound" @("node", "tools/check-transformer.mjs", "handlers-bound") @("transformer-build", "pack")
	Add-Step "transformer-handlers-unbound" @("node", "tools/check-transformer.mjs", "handlers-unbound") @("transformer-build", "pack")
	Add-Step "transformer-handlers-heard" @("node", "tools/check-transformer.mjs", "handlers-heard") @("transformer-build", "pack")
	Add-Step "transformer-handlers-compile" @("node", "tools/check-transformer.mjs", "handlers-compile") @("transformer-build", "pack")
	Add-Step "transformer-handlers-place" @("node", "tools/check-transformer.mjs", "handlers-place") "transformer-handlers-compile"
	Add-Step "transformer-handlers-play" @("node", "tools/check-transformer.mjs", "handlers-play") "transformer-handlers-place"
	Add-Step "transformer-handlers-bare" @("node", "tools/check-transformer.mjs", "handlers-bare") "pack"
	Add-Step "transformer-proxy" @("node", "tools/check-transformer.mjs", "proxy") @("transformer-build", "pack")
	Add-Step "transformer-proxy-watch" @("node", "tools/check-transformer.mjs", "proxy-watch") @("transformer-build", "pack")
	# `npx rbxts-transformer-netweave init`: what it makes of each tsconfig.json of tests/init, and the project
	# of `npm create roblox-ts` through the installed init, built by rbxtsc.
	Add-Step "transformer-init" @("node", "tools/check-transformer.mjs", "init") @("transformer-build", "pack")
	Add-Step "transformer-init-build" @("node", "tools/check-transformer.mjs", "init-build") @("pack", "consumer-macro-pack")
	# The place for the Studio check of PLAN-M2 (M2-S1), played here in both orders before Studio opens it.
	Add-Step "studio-handlers-compile" @("node", "tools/consumer.mjs", "studio-handlers-compile") @("pack", "consumer-macro-pack")
	Add-Step "studio-handlers-place" @("node", "tools/consumer.mjs", "studio-handlers-place") "studio-handlers-compile"
	Add-Step "studio-handlers-play" @("node", "tools/consumer.mjs", "studio-handlers-play") "studio-handlers-place"
	Add-Step "studio-handlers-race" @("node", "tools/consumer.mjs", "studio-handlers-race") "studio-handlers-place"
	# The sizes the transformer works out against the ones the three played games printed (PLAN-M1 N2).
	Add-Step "transformer-sizes" @("node", "tools/check-transformer.mjs", "sizes") @("transformer-wire-play", "consumer-play", "consumer-macro-play")
	Add-Step "names" @("node", "tools/exports.mjs")
	# The user documentation against what it describes (tools/check-docs.mjs): its code is the example's, what it says
	# does not compile does not, its lists are the transformer's and the declarations', and its tutorial, followed in
	# an empty folder with the two packed packages, builds a game that plays as it says.
	Add-Step "docs-snippets" @("node", "tools/check-docs.mjs", "snippets")
	Add-Step "docs-types" @("node", "tools/check-docs.mjs", "types")
	Add-Step "docs-reference" @("node", "tools/check-docs.mjs", "reference")
	Add-Step "docs-tutorial" @("node", "tools/check-docs.mjs", "tutorial") @("pack", "consumer-macro-pack")

	Add-Step "stylua" @("stylua", "--check", "tools", "tests/consumer/hand.luau", "tests/transformer/edge", "packages/netweave/macros.luau", "packages/netweave/src")
	Add-Step "luau-lsp-old" @("node", "tools/analyze.mjs", "old")
	Add-Step "luau-lsp-new" @("node", "tools/analyze.mjs", "new")

	if ($Only -ne "") {
		$wanted = @($steps | Where-Object { $_.Name -like "*$Only*" } | ForEach-Object { $_.Name })
		if ($wanted.Count -eq 0) {
			Write-Host "no step matches '$Only'" -ForegroundColor Red
			exit 1
		}
		# Backwards, because a step only ever needs an earlier one.
		for ($index = $steps.Count - 1; $index -ge 0; $index--) {
			if ($wanted -contains $steps[$index].Name) { $wanted += $steps[$index].Needs }
		}
		$steps = @($steps | Where-Object { $wanted -contains $_.Name })
	}

	# One step, wherever it runs: what it printed, its exit code, and how long it took.
	$work = {
		param([string] $root, [string[]] $command, [string] $folder)
		Set-Location -LiteralPath (Join-Path $root $folder)
		$clock = [System.Diagnostics.Stopwatch]::StartNew()
		$exe, $rest = $command
		# One argument comes back as a bare string, and splatting a string passes its characters.
		$rest = @($rest)
		# A missing executable is a terminating error under `pwsh -File`, and $LASTEXITCODE would keep
		# the previous step's value. Start from a sentinel so "did not run" cannot read as "passed".
		$global:LASTEXITCODE = -1
		try {
			$output = & $exe @rest 2>&1 | ForEach-Object { "$_" }
			$code = $LASTEXITCODE
		} catch {
			$output = @("$_")
			$code = -1
		}
		[pscustomobject]@{ Output = @($output); Code = $code; Seconds = $clock.Elapsed.TotalSeconds }
	}

	$limit = if ($Serial) { 1 } else { $Jobs }
	$failed = [System.Collections.Generic.List[string]]::new()
	$width = ($steps | ForEach-Object { $_.Name.Length } | Measure-Object -Maximum).Maximum
	$clock = [System.Diagnostics.Stopwatch]::StartNew()
	# By name: the result of each step that is over, and the job of each that is running.
	$results = @{}
	$running = @{}
	$printed = 0

	while ($printed -lt $steps.Count) {
		foreach ($name in @($running.Keys)) {
			$job = $running[$name]
			if ($job.State -eq "NotStarted" -or $job.State -eq "Running") { continue }
			$running.Remove($name)
			$told = @(Receive-Job -Job $job -Wait -AutoRemoveJob -ErrorAction SilentlyContinue -ErrorVariable broken)
			$result = $told | Where-Object { $_ -is [pscustomobject] -and $null -ne $_.PSObject.Properties["Code"] } | Select-Object -Last 1
			# A step catches what its command throws, so this is the job itself failing. It is not a pass.
			if ($null -eq $result) {
				$said = @("the job of this step ended $($job.State) and returned no result") + @($broken | ForEach-Object { "$_" })
				$result = [pscustomobject]@{ Output = $said; Code = -1; Seconds = 0 }
			}
			$results[$name] = $result
		}

		# In the order they are declared, so with one at a time that is the order they run in.
		foreach ($step in $steps) {
			if ($results.ContainsKey($step.Name) -or $running.ContainsKey($step.Name)) { continue }
			# Every step it needs has to be over, also once one of them failed: what it says names them all.
			if (@($step.Needs | Where-Object { -not $results.ContainsKey($_) }).Count -gt 0) { continue }
			$blocked = @($step.Needs | Where-Object { $results[$_].Code -ne 0 })
			if ($blocked.Count -gt 0) {
				$results[$step.Name] = [pscustomobject]@{ Output = @("not run, because $($blocked -join " and ") failed"); Code = -1; Seconds = 0 }
			} elseif ($Serial) {
				$results[$step.Name] = & $work $root $step.Command $step.Folder
			} elseif ($running.Count -lt $limit) {
				# The count above is the throttle. The job's own would queue a step behind ones it does not need.
				$running[$step.Name] = Start-ThreadJob -ScriptBlock $work -ArgumentList $root, $step.Command, $step.Folder -ThrottleLimit 256
			}
		}

		while ($printed -lt $steps.Count -and $results.ContainsKey($steps[$printed].Name)) {
			$step = $steps[$printed]
			$result = $results[$step.Name]
			$printed += 1
			$seconds = $result.Seconds.ToString("0.0")
			$label = $step.Name.PadRight($width)

			if ($result.Code -eq 0) {
				Write-Host ("OK    {0}  {1,6}s" -f $label, $seconds) -ForegroundColor Green
				if ($Show) { $result.Output | ForEach-Object { Write-Host "      $_" } }
			} else {
				$failed.Add($step.Name)
				Write-Host ("FAIL  {0}  {1,6}s  (exit {2})" -f $label, $seconds, $result.Code) -ForegroundColor Red
				$result.Output | ForEach-Object { Write-Host "      $_" }
			}
		}

		if ($printed -lt $steps.Count -and $running.Count -gt 0) { $null = Wait-Job -Job @($running.Values) -Any }
	}

	Write-Host ""

	$pace = if ($limit -eq 1) { "one at a time" } else { "up to $limit at a time" }
	if ($failed.Count -eq 0) {
		Write-Host ("all {0} steps green in {1:0.0}s, {2}" -f $steps.Count, $clock.Elapsed.TotalSeconds, $pace) -ForegroundColor Green
	} else {
		Write-Host ("{0} of {1} steps failed in {2:0.0}s, {3}: {4}" -f $failed.Count, $steps.Count, $clock.Elapsed.TotalSeconds, $pace, ($failed -join ", ")) -ForegroundColor Red
	}

	Write-Host "not run: roblox_runtime, and the Studio checks (tests/studio/studio.rbxl, tests/studio-macro/studio-macro.rbxl and tests/studio-handlers/studio-handlers.rbxl in Studio)" -ForegroundColor DarkGray

	exit $failed.Count
} finally {
	# Only when this is interrupted is there a job left: its step is stopped rather than left running.
	Get-Job | Remove-Job -Force -ErrorAction SilentlyContinue
	Pop-Location
}
