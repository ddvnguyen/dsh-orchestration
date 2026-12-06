// Verbatim excerpt of the published `@michengai/dsh-codex-ui@2.4.16`
// `lib/index.mjs` — the session gate natively probes `connection.admit()`
// (M-766). Do not "tidy" it: the applier's skip signal is an exact string
// from this file, so an edit here is a different bundle shape and the test
// stops proving anything about 2.4.16.
//
// Taken from the tarball `npm pack @michengai/dsh-codex-ui@2.4.16`:
//   lines 715-768  resolveConnectionService plus authenticateBusinessRequest
//                  and the inject list head
function __fixture_wrapper() {
/**
* 解析可用于校验业务请求的连接服务。
*
* @internal 仅供用例直接验收宿主契约，不属于本包的公开 API。
*/
function resolveConnectionService(ctx, injectedConn) {
	if (injectedConn && (typeof injectedConn.admit === "function" || typeof injectedConn.requestRejection === "function")) return injectedConn;
	const connection = ctx.get?.("connection");
	if (connection && (typeof connection.admit === "function" || typeof connection.requestRejection === "function")) return connection;
}
/**
* 所有业务 REST 依赖 connection >=0.1.2-rc.1 的 Host/Origin/Fetch Metadata 与登录检查。
* 必须在读取请求体及执行副作用前调用；不得将 undefined 以外的拒绝结果当作放行。
* 发布包信任边界由 tests/business-rest-auth.assert.ts 的真实宿主契约用例验证。
*
* @internal 仅供用例直接验收宿主契约，不属于本包的公开 API。
*/
function authenticateBusinessRequest(ctx, request, response, errorBody = (_status, message) => ({ error: message }), peer, localConnection) {
	if (peer) return true;
	const reject = (status, message) => {
		response.writeHead(status, {
			"content-type": "application/json; charset=utf-8",
			"cache-control": "no-store"
		});
		response.end(JSON.stringify(errorBody(status, message)));
		return false;
	};
	try {
		const connection = resolveConnectionService(ctx, localConnection);
		if (!connection || typeof connection.requestRejection !== "function" && typeof connection.admit !== "function") {
			ctx.logger.warn("Codex UI 业务 REST 认证不可用：缺少 connection 认证接口。");
			return reject(503, "宿主认证服务暂不可用。");
		}
		let rejection;
		if (typeof connection.admit === "function") {
			const admission = connection.admit(request);
			if (admission && typeof admission === "object") {
				if ("rejection" in admission && admission.rejection !== void 0) rejection = admission.rejection;
				else if (!("peer" in admission) || !admission.peer) rejection = 403;
			} else rejection = 503;
		} else if (typeof connection.requestRejection === "function") rejection = connection.requestRejection(request);
		if (rejection !== void 0) return reject(rejection, rejection === 401 ? "请先登录 DSH。" : rejection === 503 ? "宿主认证服务暂不可用。" : "已拒绝不可信或跨站请求。");
		return true;
	} catch (error) {
		const reason = error instanceof Error ? `${error.name}: ${error.message}` : typeof error;
		ctx.logger.warn("Codex UI 业务 REST 认证调用失败：%s", reason);
		return reject(503, "宿主认证服务暂不可用。");
	}
}
const inject = [
	"webServer",
	"profileContext",
	"pluginManager"
];
}
