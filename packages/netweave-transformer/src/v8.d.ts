/*
	The two names of V8's stack trace API that index.ts reads, which ES2022 does not declare and
	@types/node is not here to. Both are optional, so that an engine without them is a case the code
	handles rather than a crash.
*/

interface CallSite {
	getFileName(): string | null | undefined;
}

interface ErrorConstructor {
	prepareStackTrace?: ((error: Error, frames: CallSite[]) => unknown) | undefined;
	captureStackTrace?: (target: object, below?: (...args: never[]) => unknown) => void;
}
