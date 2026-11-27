<#
.SYNOPSIS
	Runs every check, in one command, from anywhere.

.DESCRIPTION
	    pwsh scripts/check.ps1              everything
	    pwsh scripts/check.ps1 -Only fuzz   only steps whose name contains "fuzz"
	    pwsh scripts/check.ps1 -Show        print every step's full output, not only failures

	Every step runs even after one fails, so one run reports the whole picture; the exit code is the
	number of failed steps. The exception is a step that reads what a failed one was to write: it fails
	without running, so it cannot pass over what an older run left. The same steps run when -Only names
	one that needs them. The shape is netweave's own scripts/check.ps1.

	The vendored copy is netweave plus packages/netweave/patches, and the vendor step proves it. Only the
	new solver analyses it, through what requires it, because under the old one it cannot pass (PLAN-M0
	D-12); stylua checks all of it, because a patch has to keep netweave's formatting.
#>
[CmdletBinding()]
param(
	[string] $Only = "",
	[switch] $Show
)

$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root

try {
	$steps = [System.Collections.Generic.List[object]]::new()

	# $needs: the steps whose output this one reads. It does not run when one of them failed.
	function Add-Step([string] $name, [string[]] $command, [string[]] $needs = @()) {
		$steps.Add([pscustomobject]@{ Name = $name; Command = $command; Needs = $needs })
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
	$runtime | ForEach-Object { Add-Step $_.BaseName @("lune", "run", "packages/netweave/tests/$($_.BaseName)") }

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
	# What takes the whole program to say (PLAN-M1 Phase 3): declarations, limits, channels nothing uses.
	Add-Step "transformer-declared" @("node", "tools/check-transformer.mjs", "declared") @("transformer-build", "pack")
	Add-Step "transformer-limits" @("node", "tools/check-transformer.mjs", "limits") @("transformer-build", "pack")
	Add-Step "transformer-unused" @("node", "tools/check-transformer.mjs", "unused") @("transformer-build", "pack")
	Add-Step "transformer-partial" @("node", "tools/check-transformer.mjs", "partial") @("transformer-build", "pack")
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
	# The sizes the transformer works out against the ones the three played games printed (PLAN-M1 N2).
	Add-Step "transformer-sizes" @("node", "tools/check-transformer.mjs", "sizes") @("transformer-wire-play", "consumer-play", "consumer-macro-play")
	Add-Step "names" @("node", "tools/exports.mjs")

	Add-Step "stylua" @("stylua", "--check", "tools", "tests/consumer/hand.luau", "packages/netweave/macros.luau", "packages/netweave/src")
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

	$failed = [System.Collections.Generic.List[string]]::new()
	$width = ($steps | ForEach-Object { $_.Name.Length } | Measure-Object -Maximum).Maximum
	$clock = [System.Diagnostics.Stopwatch]::StartNew()

	foreach ($step in $steps) {
		$started = $clock.Elapsed
		$exe, $rest = $step.Command
		# One argument comes back as a bare string, and splatting a string passes its characters.
		$rest = @($rest)
		# A missing executable is a terminating error under `pwsh -File`, and $LASTEXITCODE would keep
		# the previous step's value. Start from a sentinel so "did not run" cannot read as "passed".
		$global:LASTEXITCODE = -1
		$blocked = @($step.Needs | Where-Object { $failed -contains $_ })
		if ($blocked.Count -gt 0) {
			$output = @("not run, because $($blocked -join " and ") failed")
			$code = -1
		} else {
			try {
				$output = & $exe @rest 2>&1 | ForEach-Object { "$_" }
				$code = $LASTEXITCODE
			} catch {
				$output = @("$_")
				$code = -1
			}
		}
		$seconds = ($clock.Elapsed - $started).TotalSeconds.ToString("0.0")
		$label = $step.Name.PadRight($width)

		if ($code -eq 0) {
			Write-Host ("OK    {0}  {1,6}s" -f $label, $seconds) -ForegroundColor Green
			if ($Show) { $output | ForEach-Object { Write-Host "      $_" } }
		} else {
			$failed.Add($step.Name)
			Write-Host ("FAIL  {0}  {1,6}s  (exit {2})" -f $label, $seconds, $code) -ForegroundColor Red
			$output | ForEach-Object { Write-Host "      $_" }
		}
	}

	Write-Host ""

	if ($failed.Count -eq 0) {
		Write-Host ("all {0} steps green in {1:0.0}s" -f $steps.Count, $clock.Elapsed.TotalSeconds) -ForegroundColor Green
	} else {
		Write-Host ("{0} of {1} steps failed: {2}" -f $failed.Count, $steps.Count, ($failed -join ", ")) -ForegroundColor Red
	}

	Write-Host "not run: roblox_runtime, and the Studio checks (tests/studio/studio.rbxl in Studio)" -ForegroundColor DarkGray

	exit $failed.Count
} finally {
	Pop-Location
}
