// Verbatim excerpt of the published `@michengai/dsh-codex-ui@2.4.23`
// `lib/client.js` — the memo-shape layout the current upstream ships. Do not
// "tidy" it: the applier anchors are exact strings from this file, so an edit
// here is a different bundle shape and the test stops proving anything about
// 2.4.23.
//
// Taken from the tarball `npm pack @michengai/dsh-codex-ui@2.4.23`:
//   lines 12730-12796  the sidebar-layout model (FIXED_PANEL_IDS, parseLayout,
//                      serializeLayout, isFixed, normalizeLayout)
//   lines 12924-12942  inside `SidebarNav`: the `availableIds` memo, the
//                      `savedLayout` state, the ONE `useMemo` layout derivation
//                      the memo edit anchors on, layoutRef and persistLayout
// The two regions are joined by the smallest wrapper that parses; the code
// between them in the real bundle is unrelated to the patch.
const react = {
  useEffect() {},
  useRef: (value) => ({ current: value }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
};
		/**
		* 始终常驻的入口；Claude Style 搜索是直接操作，放在面板导航前。
		* 'dsh-claude-style.search' 源自 dsh-claude-style packages/client/src/features/search/search-trigger.ts (SEARCH_PANEL_ID)。
		*/
		const FIXED_PANEL_IDS = ["dsh-claude-style.search"];
		/** 没有保存位置时默认常驻，用户可自由调整。 */
		const DEFAULT_PINNED = ["plugins"];
		const SIDEBAR_LAYOUT_KEY = "michengai.codex-ui.sidebar-layout.v1";
		const isStringArray$1 = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
		/** 解析持久化内容；格式不符时返回 undefined，由调用方回退默认布局。 */
		function parseLayout(raw) {
			if (raw === null || raw === "") return void 0;
			try {
				const data = JSON.parse(raw);
				if (typeof data !== "object" || data === null) return void 0;
				const { pinned, more } = data;
				if (!isStringArray$1(pinned) || !isStringArray$1(more)) return void 0;
				return {
					pinned,
					more
				};
			} catch {
				return;
			}
		}
		function serializeLayout(layout) {
			return JSON.stringify({
				pinned: layout.pinned,
				more: layout.more
			});
		}
		const isFixed = (id) => FIXED_PANEL_IDS.includes(id);
		/**
		* 把已保存布局与当前实际注册的入口对齐：
		* - 固定入口由宿主恒定渲染，不写入布局数据；
		* - 保存过但已消失的入口丢弃；
		* - 未记录位置的默认常驻入口放在常驻区开头，其他新入口追加到更多末尾；
		* - 同一入口不会同时出现在两个分区。
		*/
		function normalizeLayout(saved, availableIds) {
			const available = new Set(availableIds.filter((id) => !isFixed(id)));
			const seen = /* @__PURE__ */ new Set();
			const pinned = [];
			for (const id of saved?.pinned ?? []) {
				if (!available.has(id) || seen.has(id)) continue;
				seen.add(id);
				pinned.push(id);
			}
			const more = [];
			for (const id of saved?.more ?? []) {
				if (!available.has(id) || seen.has(id)) continue;
				seen.add(id);
				more.push(id);
			}
			const defaults = DEFAULT_PINNED.filter((id) => available.has(id) && !seen.has(id));
			pinned.unshift(...defaults);
			for (const id of defaults) seen.add(id);
			for (const id of availableIds) {
				if (isFixed(id) || seen.has(id)) continue;
				seen.add(id);
				more.push(id);
			}
			return {
				pinned,
				more
			};
		}
const SidebarNav = ({ ctx, onLayoutChange, initialLayout }) => {
			const availableIds = (0, react.useMemo)(() => panels.map((p) => p.id), [panels]);
			const [savedLayout, setSavedLayout] = (0, react.useState)(() => {
				if (initialLayout) return initialLayout;
				try {
					return parseLayout(typeof localStorage !== "undefined" ? localStorage.getItem(SIDEBAR_LAYOUT_KEY) : null);
				} catch {
					return;
				}
			});
			const layout = (0, react.useMemo)(() => normalizeLayout(savedLayout, availableIds), [savedLayout, availableIds]);
			const layoutRef = (0, react.useRef)(layout);
			layoutRef.current = layout;
			const persistLayout = (0, react.useCallback)((nextLayout) => {
				setSavedLayout(nextLayout);
				try {
					if (typeof localStorage !== "undefined") localStorage.setItem(SIDEBAR_LAYOUT_KEY, serializeLayout(nextLayout));
				} catch {}
				onLayoutChange?.(nextLayout);
			}, [onLayoutChange]);
	return null;
};
