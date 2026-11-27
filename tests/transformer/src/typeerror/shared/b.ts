import { count } from "shared/a";

export function twice(): string {
	return count * 2; // expect: TS2322
}
