import { jsx as _jsx } from "@solidjs/web/jsx-runtime";
import { ConvexProvider, convexClient } from "./convex-client";
export default function AppConvexProvider(props) {
    return (_jsx(ConvexProvider, { client: convexClient, children: props.children }));
}
