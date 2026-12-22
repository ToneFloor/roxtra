// One queue for every picture and model this page asks for.
import { read } from "../net";
import { makeRenderer } from "./render";
export const renderAvatar = makeRenderer(read);
