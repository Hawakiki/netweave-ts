import { factory } from "shared/net";

factory.client.doors.send({
	open: new Map<boolean, number>([
		[true, 2],
		[false, 5],
	]),
});
