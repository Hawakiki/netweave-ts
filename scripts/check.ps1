<#
.SYNOPSIS
	Runs every check, in one command, from anywhere.

.DESCRIPTION
	    pwsh scripts/check.ps1              everything
	    pwsh scripts/check.ps1 -Only fuzz   only steps whose name contains "fuzz"
	    pwsh scripts/check.ps1 -Show        print every step's full output, not only failures

	Every step runs even after one fails, so one run reports the whole picture; the exit code is the
	number of failed steps. The shape is netweave's own scripts/check.ps1.

	The vendored copy is not analysed here: netweave analyses it, the pin proves it is the same bytes,
	and under the old solver it cannot pass (PLAN-M0 D-12).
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

	function Add-Step([string] $name, [string[]] $command) {
		$steps.Add([pscustomobject]@{ Name = $name; Command = $command })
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

	if ($Only -ne "") {
		$steps = @($steps | Where-Object { $_.Name -like "*$Only*" })
		if ($steps.Count -eq 0) {
			Write-Host "no step matches '$Only'" -ForegroundColor Red
			exit 1
		}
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
		try {
			$output = & $exe @rest 2>&1 | ForEach-Object { "$_" }
			$code = $LASTEXITCODE
		} catch {
			$output = @("$_")
			$code = -1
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

	Write-Host "not run: roblox_runtime and the Studio checks in docs/milestone need Studio" -ForegroundColor DarkGray

	exit $failed.Count
} finally {
	Pop-Location
}
