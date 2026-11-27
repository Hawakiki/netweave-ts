import { chat } from "shared/chat";

chat.client.shout.listen(line => {
	print(`heard: ${line}`);
});

chat.client.say.send("is anybody here?");
