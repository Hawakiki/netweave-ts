/*
	The Studio checks (PLAN-M0 section 7, S2 and S3), printed as the lines tools/place.luau counts, so
	this place is played in the loopback before anybody opens it in Studio:

	    CHECK ok <name>
	    CHECK FAILED <name>: <why>
*/

export const tally = { passed: 0, failed: new Array<string>() };

export function check(name: string, holds: boolean, why = "it does not hold") {
	if (holds) tally.passed += 1;
	else tally.failed.push(`${name}: ${why}`);
	print(holds ? `CHECK ok ${name}` : `CHECK FAILED ${name}: ${why}`);
}

/* Waits until something is true, and says whether it came true in time. */
export function waitFor(holds: () => boolean, seconds = 30): boolean {
	const deadline = os.clock() + seconds;
	while (!holds()) {
		if (os.clock() > deadline) return false;
		task.wait();
	}
	return true;
}
