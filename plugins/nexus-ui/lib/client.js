window.__ModuleLoader__.load({
	id: "@hydra/nexus-ui",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region \0dsh-css:/mnt/WorkDisk/Workplace/dsh-orchestration/external/deepseek-harness/packages/client/ui-fleet-ui-overrides/src/client/styles.module.css.mjs
		const css = "[class*=ConversationSession] nav[class*=tabs],[class*=header] nav[class*=viewTabs],header[class*=_header] [role=tablist],header[class*=_header] [class*=_tabs]{display:none!important}[class*=ConversationSession] header[class*=header],header[class*=_header]{padding-top:4px;padding-bottom:4px}header[class*=_header] [class*=_titleRow]{margin-bottom:0}._4mjoia_statsRow{min-height:18px;color:var(--dsw-alias-text-secondary,#8a8f98);white-space:nowrap;text-overflow:ellipsis;flex-wrap:wrap;align-items:center;gap:6px;padding:1px 2px;font-size:12px;line-height:18px;display:flex;overflow:hidden}._4mjoia_statsSep{color:var(--dsw-alias-border-secondary,#3a3f46)}._4mjoia_contextSummaryRow{z-index:2;font-variant-numeric:tabular-nums;color:var(--dsw-alias-text-secondary,#8a8f98);background:var(--dsw-surface,var(--dsw-alias-bg-secondary,#1b1d21));border-bottom:1px solid var(--dsw-alias-border-secondary,#3a3f46);white-space:nowrap;flex-wrap:wrap;align-items:center;gap:4px;padding:2px 8px;font-size:11px;line-height:16px;display:flex;position:sticky;top:0;overflow:hidden}._4mjoia_cellSep{color:var(--dsw-alias-border-secondary,#3a3f46);margin:0 4px}._4mjoia_cell{font-variant-numeric:tabular-nums}._4mjoia_cellLabel{color:var(--dsw-alias-label-tertiary,#6b7280);margin-right:2px}._4mjoia_cacheHit{color:var(--dsw-alias-label-tertiary,#6b7280);margin-left:4px;font-size:10px}._4mjoia_contextMeterRing{flex-shrink:0}._4mjoia_contextMeterTrack{fill:none;stroke:var(--dsw-alias-border-l3,#374151);stroke-width:2px}._4mjoia_contextMeterFill{fill:none;stroke:var(--dsw-alias-label-tertiary,#9ca3af);stroke-width:2px;stroke-linecap:round}._4mjoia_contextSummaryRow{flex-direction:column;gap:4px;width:100%;display:flex}._4mjoia_contextSummaryLine1{align-items:center;gap:8px;width:100%;display:flex}._4mjoia_contextSummaryLine2{justify-content:flex-start;align-items:center;gap:12px;width:100%;padding-left:0;display:flex}._4mjoia_contextSummaryLine3{width:100%;color:var(--dsw-alias-label-secondary,#9ca3af);justify-content:flex-start;align-items:center;gap:8px;padding-left:0;font-size:11px;display:flex}._4mjoia_contextSummaryLine3 span{white-space:nowrap}._4mjoia_contextSummaryLine2{justify-content:flex-start;align-items:center;gap:12px;padding-left:0;display:flex}._4mjoia_contextPercent{color:var(--dsw-alias-label-primary,#fff);white-space:nowrap;min-width:80px;font-weight:500}._4mjoia_contextProgressBar{background:var(--dsw-alias-border-l3,#374151);border-radius:2px;flex:1;min-width:200px;height:4px;display:flex;overflow:hidden}._4mjoia_progressSegment{height:100%;transition:width .3s}._4mjoia_segSystem{background:var(--dsw-static-neutral-bluish-400,#60a5fa)}._4mjoia_segTools{background:#a78bfa}._4mjoia_segMessages{background:var(--dsw-static-blue-450,#3b82f6)}._4mjoia_contextTokens{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-secondary,#9ca3af);margin-left:8px}._4mjoia_contextBreakdown{border-left:1px solid var(--dsw-alias-border-l3,#374151);align-items:center;gap:12px;margin-left:8px;padding-left:8px;display:flex}._4mjoia_breakdownItem{color:var(--dsw-alias-label-secondary,#9ca3af);align-items:center;gap:4px;font-size:11px;display:flex}._4mjoia_breakdownDot{border-radius:2px;width:8px;height:8px}._4mjoia_dotSystem{background:var(--dsw-static-neutral-bluish-400,#60a5fa)}._4mjoia_dotTools{background:#a78bfa}._4mjoia_dotMessages{background:var(--dsw-static-blue-450,#3b82f6)}._4mjoia_root{display:inline-flex;position:relative}._4mjoia_trigger{width:28px;height:28px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;border-radius:999px;flex:none;place-items:center;display:grid}._4mjoia_trigger:hover{background:var(--dsw-alias-interactive-bg-hover)}._4mjoia_track{fill:none;stroke:var(--dsw-alias-border-l3);stroke-width:2px}._4mjoia_fill{fill:none;stroke:var(--dsw-alias-label-tertiary);stroke-width:2px;stroke-linecap:round}._4mjoia_panel{z-index:100;box-sizing:border-box;border:1px solid var(--dsw-alias-border-inverted);background:var(--dsw-specific-menu);width:264px;box-shadow:var(--dsw-shadow-lv3);color:var(--dsw-alias-label-secondary);cursor:default;border-radius:12px;padding:12px;font-size:12px;line-height:20px;position:absolute;bottom:calc(100% + 8px);right:0}._4mjoia_header{align-items:center;gap:6px;display:flex}._4mjoia_figures{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);margin-left:auto;font-weight:500}._4mjoia_percent{color:var(--dsw-alias-label-primary);font-weight:500}._4mjoia_headline{color:var(--dsw-alias-label-tertiary)}._4mjoia_headline:empty{display:none}._4mjoia_bar{background:var(--dsw-alias-interactive-bg-hover);border-radius:999px;gap:1px;height:4px;margin:10px 0 12px;display:flex;overflow:hidden}._4mjoia_segment{background:var(--meter-tint,var(--dsw-alias-label-tertiary));border-radius:1px;flex:none;min-width:2px;height:100%}._4mjoia_swatch{background:var(--meter-tint);vertical-align:baseline;border-radius:2px;width:8px;height:8px;margin-right:6px;display:inline-block}._4mjoia_colorSystem{--meter-tint:var(--dsw-static-neutral-bluish-400)}._4mjoia_colorTools{--meter-tint:#a78bfa}._4mjoia_colorMessages{--meter-tint:var(--dsw-static-blue-450)}._4mjoia_rows{margin:6px 0 0}._4mjoia_row{justify-content:space-between;align-items:center;gap:12px;padding:2px 0;display:flex}._4mjoia_row dt{color:var(--dsw-alias-label-secondary)}._4mjoia_row dd{font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary);margin:0}._4mjoia_viewToggleBtn{border:1px solid var(--dsw-alias-border-secondary,#3a3f46);background:var(--dsw-alias-bg-primary,#0d0e10);color:var(--dsw-alias-text-secondary,#8a8f98);cursor:pointer;white-space:nowrap;border-radius:4px;padding:2px 8px;font-size:11px;transition:all .15s}._4mjoia_viewToggleBtn:hover{background:var(--dsw-alias-bg-hover,#1a1b1e);color:var(--dsw-alias-text-primary,#fff)}._4mjoia_contextIconRoot{display:inline-flex;position:relative}._4mjoia_contextIconTrigger{width:28px;height:28px;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;border-radius:999px;place-items:center;display:grid}._4mjoia_contextIconTrigger:hover{background:var(--dsw-alias-interactive-bg-hover)}._4mjoia_contextIconHint{border-top:1px solid var(--dsw-alias-border-secondary);color:var(--dsw-alias-text-secondary);margin-top:8px;padding-top:8px;font-size:10px}._4mjoia_viewToggleFab{border:1px solid var(--dsw-alias-border-secondary,#3a3f46);background:var(--dsw-alias-bg-primary,#0d0e10);color:var(--dsw-alias-text-secondary,#8a8f98);cursor:pointer;white-space:nowrap;border-radius:4px;padding:2px 8px;font-size:11px;transition:all .15s}._4mjoia_viewToggleFab:hover{background:var(--dsw-alias-bg-hover,#1a1b1e);color:var(--dsw-alias-text-primary,#fff)}._4mjoia_fleetManager{padding:0 4px}._4mjoia_fleetManagerDesc{color:var(--dsw-alias-label-secondary,#888);margin-bottom:16px;font-size:12px;line-height:1.5}._4mjoia_fleetSectionHeader{text-transform:uppercase;letter-spacing:.5px;color:var(--dsw-alias-label-tertiary,#666);margin:16px 0 8px 4px;font-size:11px;font-weight:600}._4mjoia_fleetPluginRow{background:var(--dsw-alias-bg-secondary,#1e1e22);cursor:pointer;border-radius:8px;justify-content:space-between;align-items:center;margin-bottom:4px;padding:10px 12px;transition:background .15s;display:flex}._4mjoia_fleetPluginRow:hover{background:var(--dsw-alias-bg-l2,#2a2a30)}._4mjoia_fleetPluginInfo{flex:1;min-width:0}._4mjoia_fleetPluginName{color:var(--dsw-alias-text-primary,#e0e0e0);font-size:13px;font-weight:500}._4mjoia_fleetPluginId{color:var(--dsw-alias-label-secondary,#666);margin-top:2px;font-size:11px}._4mjoia_fleetToggle{cursor:pointer;border:none;border-radius:10px;flex-shrink:0;width:36px;height:20px;padding:0;transition:background .2s;position:relative}._4mjoia_fleetToggleOn{background:#4ade80}._4mjoia_fleetToggleOff{background:#555}._4mjoia_fleetToggleKnob{background:#fff;border-radius:50%;width:16px;height:16px;transition:left .2s;position:absolute;top:2px;left:2px}._4mjoia_fleetToggleKnobOn{left:18px}";
		const tagId = "@hydra/nexus-ui/styles";
		if (typeof document !== "undefined" && document.querySelector('style[data-plugin-css="@hydra/nexus-ui/styles"]') === null) {
			const tag = document.createElement("style");
			tag.dataset.plugin = "@hydra/nexus-ui";
			tag.dataset.pluginCss = tagId;
			tag.textContent = css;
			document.head.appendChild(tag);
		}
		var styles_module_css_default = {
			"colorTools": "_4mjoia_colorTools",
			"row": "_4mjoia_row",
			"progressSegment": "_4mjoia_progressSegment",
			"contextSummaryLine1": "_4mjoia_contextSummaryLine1",
			"contextIconRoot": "_4mjoia_contextIconRoot",
			"segMessages": "_4mjoia_segMessages",
			"breakdownItem": "_4mjoia_breakdownItem",
			"statsRow": "_4mjoia_statsRow",
			"fleetManagerDesc": "_4mjoia_fleetManagerDesc",
			"contextMeterRing": "_4mjoia_contextMeterRing",
			"dotSystem": "_4mjoia_dotSystem",
			"cacheHit": "_4mjoia_cacheHit",
			"headline": "_4mjoia_headline",
			"segment": "_4mjoia_segment",
			"cellSep": "_4mjoia_cellSep",
			"swatch": "_4mjoia_swatch",
			"track": "_4mjoia_track",
			"figures": "_4mjoia_figures",
			"fleetToggleOff": "_4mjoia_fleetToggleOff",
			"fleetSectionHeader": "_4mjoia_fleetSectionHeader",
			"bar": "_4mjoia_bar",
			"viewToggleFab": "_4mjoia_viewToggleFab",
			"contextIconTrigger": "_4mjoia_contextIconTrigger",
			"colorMessages": "_4mjoia_colorMessages",
			"colorSystem": "_4mjoia_colorSystem",
			"rows": "_4mjoia_rows",
			"dotTools": "_4mjoia_dotTools",
			"contextSummaryRow": "_4mjoia_contextSummaryRow",
			"contextSummaryLine2": "_4mjoia_contextSummaryLine2",
			"contextProgressBar": "_4mjoia_contextProgressBar",
			"root": "_4mjoia_root",
			"panel": "_4mjoia_panel",
			"contextTokens": "_4mjoia_contextTokens",
			"fleetPluginName": "_4mjoia_fleetPluginName",
			"header": "_4mjoia_header",
			"segSystem": "_4mjoia_segSystem",
			"fleetManager": "_4mjoia_fleetManager",
			"contextIconHint": "_4mjoia_contextIconHint",
			"fleetPluginId": "_4mjoia_fleetPluginId",
			"fleetPluginRow": "_4mjoia_fleetPluginRow",
			"trigger": "_4mjoia_trigger",
			"cell": "_4mjoia_cell",
			"contextMeterTrack": "_4mjoia_contextMeterTrack",
			"percent": "_4mjoia_percent",
			"fill": "_4mjoia_fill",
			"fleetToggleOn": "_4mjoia_fleetToggleOn",
			"breakdownDot": "_4mjoia_breakdownDot",
			"contextBreakdown": "_4mjoia_contextBreakdown",
			"contextMeterFill": "_4mjoia_contextMeterFill",
			"fleetToggleKnob": "_4mjoia_fleetToggleKnob",
			"viewToggleBtn": "_4mjoia_viewToggleBtn",
			"dotMessages": "_4mjoia_dotMessages",
			"contextSummaryLine3": "_4mjoia_contextSummaryLine3",
			"segTools": "_4mjoia_segTools",
			"fleetToggleKnobOn": "_4mjoia_fleetToggleKnobOn",
			"cellLabel": "_4mjoia_cellLabel",
			"statsSep": "_4mjoia_statsSep",
			"contextPercent": "_4mjoia_contextPercent",
			"fleetToggle": "_4mjoia_fleetToggle",
			"fleetPluginInfo": "_4mjoia_fleetPluginInfo"
		};
		//#endregion
		//#region src/client/FleetStatsLine.tsx
		/**
		* FleetStatsLine — replacement for DSH's StatsLine, registered into the
		* `conversation.composer.dock` slot under the SAME cell id (`'stats'`) so it
		* shadows the shipped entry. It trades the input/output token figures for
		* context occupancy while keeping the count/duration strip and the cache-hit
		* share:
		*
		*   `13 turns · 68 steps | LLM 13m50s · Tools 45m12s | Context: 45% (135K/300K) | Cache: 96%`
		*
		* Data rides the same durable projections as DSH's StatsLine (whole-log
		* values survive paging and compaction):
		* - `sessionStats`      → turns / steps / LLM wall time
		* - `contextPressure`   → context size (used tokens + window capacity)
		* - `tokenUsage`        → cache-hit share of billed input
		* @module @hydra/dsh-fleet-ui-overrides/client
		*/
		/** Compact token count: 517 / 12.2K / 517K / 1.2M (one decimal under three digits). */
		function formatTokens(n) {
			const scaled = (v) => v >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
			if (n < 1e3) return String(n);
			if (n < 1e6) return `${scaled(n / 1e3)}K`;
			return `${scaled(n / 1e6)}M`;
		}
		/** Compact duration: 45.2s under a minute, 13m50s from there on. */
		function formatDuration(ms) {
			const s = ms / 1e3;
			if (s < 60) return `${Math.round(s * 10) / 10}s`;
			const whole = Math.round(s);
			return `${Math.floor(whole / 60)}m${whole % 60}s`;
		}
		/** Sum the three disjoint prompt-side billing buckets. */
		function billedInputTokens(usage) {
			return usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
		}
		/** Cache-hit share of prompt-side input over the whole durable log. */
		function cacheHitPercent(usage) {
			const denominator = billedInputTokens(usage);
			return denominator === 0 ? null : Math.round(usage.cacheReadTokens / denominator * 100);
		}
		/**
		* Approximate context occupancy — mirrored from DSH's StatsLine reader:
		* the numerator is `projectedTokens` (provider sample carried over surface
		* movement since), falling back to the bare `pressureTokens` sample.
		* @param pressure - the session's context-pressure projection value.
		* @returns occupancy with its numerator and denominator, or null until both values are known.
		*/
		function contextOccupancy(pressure) {
			const usedTokens = pressure?.projectedTokens ?? pressure?.pressureTokens;
			if (usedTokens === void 0 || pressure?.contextWindow === void 0) return null;
			return {
				usedTokens,
				contextWindow: pressure.contextWindow,
				percent: Math.min(100, Math.round(usedTokens / pressure.contextWindow * 100))
			};
		}
		/**
		* Fold assistant nodes into window-scoped display totals — the FALLBACK for
		* assemblies without the `sessionStats` projection (field names mirror the
		* projection's so the two swap wholesale, per DSH's StatsLine pattern).
		* @param nodes - snapshot nodes.
		* @returns fallback counts and summed LLM wall time.
		*/
		function deriveWindowStats(nodes) {
			const turns = /* @__PURE__ */ new Set();
			let steps = 0;
			let llmMs = 0;
			let toolMs = 0;
			for (const node of nodes) {
				if (node.kind === "tool-result") {
					if (node.callTime !== null) toolMs += Math.max(0, node.time - node.callTime);
					continue;
				}
				if (node.kind !== "assistant") continue;
				turns.add(node.turn);
				steps += 1;
				if (node.timing !== void 0 && node.timing.stepStartTime !== null) llmMs += Math.max(0, node.timing.completedTime - node.timing.stepStartTime);
			}
			return {
				turns: turns.size,
				steps,
				llmMs,
				toolMs
			};
		}
		/**
		* The fleet status line. Pipe-separated groups (figma stats strip); a group
		* with no data drops out whole, and the row renders nothing at all before
		* any data exists.
		*
		* In trajectory view: shows Token In/Out
		* In chat view: shows Context % and Cache %
		*/
		const FleetStatsLine = (0, react.memo)(function FleetStatsLine({ useSession, useProjection }) {
			const settledNodes = useSession((s) => s.chat.legacy.nodes);
			const usage = useProjection("tokenUsage");
			const pressure = useProjection("contextPressure");
			const projected = useProjection("sessionStats");
			const stats = (0, react.useMemo)(() => projected ?? deriveWindowStats(settledNodes), [projected, settledNodes]);
			const [isTrajectory, setIsTrajectory] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				const checkView = () => {
					const hasTrajectory = document.querySelector("[data-trajectory-context-summary]") !== null;
					setIsTrajectory(hasTrajectory);
				};
				checkView();
				const interval = setInterval(checkView, 500);
				return () => clearInterval(interval);
			}, []);
			const groups = [];
			if (stats.steps > 0) groups.push(`${stats.turns} ${stats.turns === 1 ? "turn" : "turns"} · ${stats.steps} ${stats.steps === 1 ? "step" : "steps"}`);
			const durations = [];
			if (stats.llmMs > 0) durations.push(`LLM ${formatDuration(stats.llmMs)}`);
			if (stats.toolMs > 0) durations.push(`Tools ${formatDuration(stats.toolMs)}`);
			if (durations.length > 0) groups.push(durations.join(" · "));
			if (isTrajectory) {
				if (usage !== void 0 && (billedInputTokens(usage) > 0 || usage.outputTokens > 0)) {
					const input = billedInputTokens(usage);
					const output = usage.outputTokens;
					const cacheRead = usage.cacheReadTokens;
					const cacheHit = cacheHitPercent(usage);
					const inputStr = cacheHit !== null ? `Total Token In ${formatTokens(input)} (${formatTokens(cacheRead)} cache ${cacheHit}%)` : `Total Token In ${formatTokens(input)}`;
					groups.push(inputStr);
					groups.push(`Out ${formatTokens(output)}`);
				}
			} else {
				const occupancy = contextOccupancy(pressure);
				if (occupancy !== null) groups.push(`Context: ${occupancy.percent}% (${formatTokens(occupancy.usedTokens)}/${formatTokens(occupancy.contextWindow)})`);
				if (usage !== void 0) {
					const cacheHit = cacheHitPercent(usage);
					if (cacheHit !== null) groups.push(`Cache: ${cacheHit}%`);
				}
			}
			if (groups.length === 0) return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: styles_module_css_default.statsRow,
				"data-nexus-stats-line": true,
				children: groups.map((group, i) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react.Fragment, { children: [i > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: styles_module_css_default.statsSep,
					"aria-hidden": true,
					children: "|"
				}), " "] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: group })] }, group))
			});
		});
		//#endregion
		//#region src/client/ContextSummaryRow.tsx
		/**
		* ContextSummaryRow — sticky trajectory header row with context breakdown.
		*
		* Shows:
		* - Line 1: Context percentage + full-width colored progress bar
		* - Line 2: Breakdown labels with colored dots
		* - Line 3: Full status line (turns, steps, LLM time, Token In/Out)
		*
		* @module @hydra/dsh-fleet-ui-overrides/client
		*/
		/**
		* Context summary row with colored progress bar, breakdown, and status line.
		*/
		const ContextSummaryRow = (0, react.memo)(function ContextSummaryRow({ usage, pressure, breakdown, stats }) {
			const used = pressure?.projectedTokens;
			const windowSize = pressure?.contextWindow;
			const systemTokens = breakdown?.systemTokens ?? 0;
			const toolsTokens = breakdown?.toolsTokens ?? 0;
			const messageTokens = breakdown?.messageTokens ?? 0;
			const turns = stats?.turns ?? 0;
			const steps = stats?.steps ?? 0;
			const llmMs = stats?.llmMs ?? 0;
			const [toolMs, setToolMs] = (0, react.useState)(0);
			(0, react.useEffect)(() => {
				const readToolMs = () => {
					const el = document.querySelector("[data-nexus-stats-line]");
					if (!el) return;
					const text = el.textContent || "";
					const match = text.match(/Tools\s+(\d+)m(\d+(?:\.\d+)?)s/);
					if (match) {
						setToolMs(parseInt(match[1]) * 6e4 + parseFloat(match[2]) * 1e3);
						return;
					}
					const matchSec = text.match(/Tools\s+(\d+(?:\.\d+)?)s/);
					if (matchSec) setToolMs(parseFloat(matchSec[1]) * 1e3);
				};
				readToolMs();
				const interval = setInterval(readToolMs, 1e3);
				return () => clearInterval(interval);
			}, []);
			if (used === void 0 && windowSize === void 0) return null;
			const percent = used !== void 0 && windowSize !== void 0 ? Math.min(100, Math.round(used / windowSize * 100)) : 0;
			const total = systemTokens + toolsTokens + messageTokens;
			const systemWidth = total > 0 ? systemTokens / used * percent : 0;
			const toolsWidth = total > 0 ? toolsTokens / used * percent : 0;
			const messagesWidth = total > 0 ? messageTokens / used * percent : 0;
			const input = usage?.inputTokens ?? 0;
			const output = usage?.outputTokens ?? 0;
			const cacheRead = usage?.cacheReadTokens ?? 0;
			const cacheHit = input > 0 && cacheRead > 0 ? Math.round(cacheRead / input * 100) : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: styles_module_css_default.contextSummaryRow,
				"data-trajectory-context-summary": true,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: styles_module_css_default.contextSummaryLine1,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: styles_module_css_default.contextPercent,
								children: [
									"Context ",
									percent,
									"%"
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: styles_module_css_default.contextProgressBar,
								children: [
									systemWidth > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: `${styles_module_css_default.progressSegment} ${styles_module_css_default.segSystem}`,
										style: { width: `${systemWidth}%` }
									}),
									toolsWidth > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: `${styles_module_css_default.progressSegment} ${styles_module_css_default.segTools}`,
										style: { width: `${toolsWidth}%` }
									}),
									messagesWidth > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: `${styles_module_css_default.progressSegment} ${styles_module_css_default.segMessages}`,
										style: { width: `${messagesWidth}%` }
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: styles_module_css_default.contextTokens,
								children: [
									formatTokens(used),
									" / ",
									formatTokens(windowSize)
								]
							})
						]
					}),
					total > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: styles_module_css_default.contextSummaryLine2,
						children: [
							systemTokens > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: styles_module_css_default.breakdownItem,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${styles_module_css_default.breakdownDot} ${styles_module_css_default.dotSystem}` }),
									"System prompt ~",
									formatTokens(systemTokens)
								]
							}),
							toolsTokens > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: styles_module_css_default.breakdownItem,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${styles_module_css_default.breakdownDot} ${styles_module_css_default.dotTools}` }),
									"Tools ~",
									formatTokens(toolsTokens)
								]
							}),
							messageTokens > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: styles_module_css_default.breakdownItem,
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${styles_module_css_default.breakdownDot} ${styles_module_css_default.dotMessages}` }),
									"Messages ~",
									formatTokens(messageTokens)
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: styles_module_css_default.contextSummaryLine3,
						children: [
							turns > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								turns,
								" turns · ",
								steps,
								" steps"
							] }),
							llmMs > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["LLM ", formatDuration(llmMs)] }),
							toolMs > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["Tools ", formatDuration(toolMs)] }),
							input > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								"Total Token In ",
								formatTokens(input),
								cacheHit !== null ? ` (${formatTokens(cacheRead)} cache ${cacheHit}%)` : ""
							] }),
							output > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["Out ", formatTokens(output)] })
						]
					})
				]
			});
		});
		//#endregion
		//#region src/client/FleetPluginManager.tsx
		/**
		* FleetPluginManager — Settings page with hot toggle switches for fleet plugins.
		* Reads loader entries from DSH's internal state and toggles via cordis.patch.yml.
		*
		* @module @hydra/dsh-fleet-ui-overrides/client
		*/
		/** Fleet plugin IDs and their display names/descriptions. */
		const FLEET_PLUGINS = [
			{
				id: "fleet-agent",
				name: "Fleet Agent",
				desc: "Agent identity + tools + signing"
			},
			{
				id: "fleet-teams",
				name: "Fleet Teams",
				desc: "Team/room management"
			},
			{
				id: "fleet-teams-ui",
				name: "Fleet Teams UI",
				desc: "Team browser + settings pages"
			},
			{
				id: "fleet-board",
				name: "Fleet Board",
				desc: "Transparency feed"
			},
			{
				id: "fleet-budget",
				name: "Fleet Budget",
				desc: "Cost tracking + escalation"
			},
			{
				id: "fleet-policy",
				name: "Fleet Policy",
				desc: "Command policy + guardrails"
			},
			{
				id: "fleet-settings",
				name: "Fleet Settings",
				desc: "Fleet configuration UI"
			},
			{
				id: "fleet-schedule",
				name: "Fleet Schedule",
				desc: "Heartbeat/scheduler system"
			},
			{
				id: "fleet-datasource",
				name: "Fleet Datasource",
				desc: "External data connections"
			},
			{
				id: "fleet-github",
				name: "Fleet GitHub",
				desc: "GitHub App auth + PR mgmt"
			}
		];
		/** Special entries (UI/skin) that can also be toggled. */
		const SPECIAL_ENTRIES = [
			{
				id: "ui-fleet-sidebar",
				name: "Fleet Sidebar",
				desc: "Fleet sidebar panel"
			},
			{
				id: "ui-fleet-settings",
				name: "Fleet Settings UI",
				desc: "Fleet settings page"
			},
			{
				id: "ui-fleet-ui-overrides",
				name: "Fleet UI Overrides",
				desc: "Context ring, trajectory, stats"
			},
			{
				id: "dsh-hydra-skin",
				name: "Hydra Skin",
				desc: "Hydra Fleet UI skin (CSS/hooks)"
			}
		];
		[...FLEET_PLUGINS, ...SPECIAL_ENTRIES];
		/**
		* Read the disabled states from DSH's loader entries.
		* DSH stores loader state in window.__DSH_BOOT__ or the Cordis runtime.
		*/
		function readLoaderStates() {
			const disabled = {};
			try {
				const boot = window.__DSH_BOOT__;
				if (boot?.entries) {
					for (const entry of boot.entries) if (entry.id && entry.disabled) disabled[entry.id] = true;
				}
			} catch {}
			try {
				const app = window.__CORDIS_APP__;
				if (app?.loader?.entries) {
					for (const entry of app.loader.entries()) if (entry.options?.disabled) disabled[entry.options.name || entry.options.id] = true;
				}
			} catch {}
			return disabled;
		}
		/**
		* Toggle a plugin by writing to cordis.patch.yml via the DSH settings API.
		* DSH's settings page has a file write endpoint for cordis.patch.yml.
		*/
		async function toggleViaSettings(pluginId, disabled) {
			try {
				if ((await fetch("/api/settings/cordis-patch", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						pluginId,
						disabled
					})
				})).ok) return true;
			} catch {}
			try {
				if ((await fetch("/api/profile/cordis-patch", {
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({
						pluginId,
						disabled
					})
				})).ok) return true;
			} catch {}
			return false;
		}
		/**
		* Fleet plugin manager settings page.
		* Shows toggle switches for each fleet plugin.
		*/
		const FleetPluginManager = (0, react.memo)(function FleetPluginManager({ host }) {
			const [states, setStates] = (0, react.useState)({});
			const [loading, setLoading] = (0, react.useState)(true);
			(0, react.useEffect)(() => {
				const loaderStates = readLoaderStates();
				setStates(loaderStates);
				setLoading(false);
			}, []);
			const handleToggle = async (pluginId) => {
				const current = states[pluginId] ?? false;
				const newDisabled = !current;
				setStates((prev) => ({
					...prev,
					[pluginId]: newDisabled
				}));
				if (!await toggleViaSettings(pluginId, newDisabled)) setStates((prev) => ({
					...prev,
					[pluginId]: current
				}));
			};
			if (loading) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				style: {
					padding: "16px",
					color: "var(--dsw-alias-label-secondary, #888)"
				},
				children: "Loading fleet plugins..."
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: styles_module_css_default.fleetManager,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: styles_module_css_default.fleetManagerDesc,
						children: "Hot toggle fleet plugins and the Hydra skin on/off. Changes apply via DSH HMR (~1s), no restart needed."
					}),
					FLEET_PLUGINS.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: styles_module_css_default.fleetSectionHeader,
						children: "Fleet Plugins"
					}), FLEET_PLUGINS.map((plugin) => {
						const disabled = states[plugin.id] ?? false;
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: styles_module_css_default.fleetPluginRow,
							onClick: () => handleToggle(plugin.id),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: styles_module_css_default.fleetPluginInfo,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: styles_module_css_default.fleetPluginName,
									children: plugin.name
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: styles_module_css_default.fleetPluginId,
									children: [
										plugin.id,
										" — ",
										plugin.desc
									]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: `${styles_module_css_default.fleetToggle} ${disabled ? styles_module_css_default.fleetToggleOff : styles_module_css_default.fleetToggleOn}`,
								onClick: (e) => {
									e.stopPropagation();
									handleToggle(plugin.id);
								},
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${styles_module_css_default.fleetToggleKnob} ${disabled ? "" : styles_module_css_default.fleetToggleKnobOn}` })
							})]
						}, plugin.id);
					})] }),
					SPECIAL_ENTRIES.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: styles_module_css_default.fleetSectionHeader,
						children: "UI & Skin"
					}), SPECIAL_ENTRIES.map((plugin) => {
						const disabled = states[plugin.id] ?? false;
						return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: styles_module_css_default.fleetPluginRow,
							onClick: () => handleToggle(plugin.id),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: styles_module_css_default.fleetPluginInfo,
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: styles_module_css_default.fleetPluginName,
									children: plugin.name
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: styles_module_css_default.fleetPluginId,
									children: [
										plugin.id,
										" — ",
										plugin.desc
									]
								})]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								className: `${styles_module_css_default.fleetToggle} ${disabled ? styles_module_css_default.fleetToggleOff : styles_module_css_default.fleetToggleOn}`,
								onClick: (e) => {
									e.stopPropagation();
									handleToggle(plugin.id);
								},
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: `${styles_module_css_default.fleetToggleKnob} ${disabled ? "" : styles_module_css_default.fleetToggleKnobOn}` })
							})]
						}, plugin.id);
					})] })
				]
			});
		});
		//#endregion
		//#region src/client/index.ts
		const inject = ["slots"];
		/** The trajectory view id used by DSH's view system. */
		const TRAJECTORY_VIEW_ID = "trajectory";
		/**
		* Finds and clicks the tab button for the given view id.
		*/
		function clickTab(viewId) {
			const tabs = document.querySelectorAll("[role=\"tab\"]");
			for (const tab of tabs) {
				const text = tab.textContent?.toLowerCase() ?? "";
				if (viewId === TRAJECTORY_VIEW_ID && text.includes("traj")) {
					tab.click();
					return true;
				}
				if (viewId === "" && (text.includes("chat") || text === "")) {
					tab.click();
					return true;
				}
			}
			return false;
		}
		/**
		* Detects which view is currently active by checking the selected tab.
		*/
		function getActiveView() {
			if ((document.querySelector("[role=\"tab\"][aria-selected=\"true\"]")?.textContent?.toLowerCase() ?? "").includes("traj")) return TRAJECTORY_VIEW_ID;
			return "chat";
		}
		/**
		* Toggles between chat and trajectory views by clicking the inactive tab.
		*/
		function toggleView() {
			if (getActiveView() === TRAJECTORY_VIEW_ID) clickTab("");
			else clickTab(TRAJECTORY_VIEW_ID);
		}
		/**
		* Finds DSH's built-in context ring button in the INPUT AREA and intercepts
		* its click to toggle views instead of opening the breakdown panel.
		*
		* IMPORTANT: We only intercept the context ring in the input area (near the
		* send button), NOT the Context button in the trajectory toolbar. The
		* trajectory toolbar's Context button controls the context detail panel.
		*
		* DSH's ContextMeter renders: <button class="...trigger" onClick={setOpen(!open)}>
		* We add a capture-phase listener that prevents the default behavior
		* and toggles the view instead.
		*
		* The breakdown panel is still accessible via hover (we'll show it on hover).
		*/
		function interceptContextRing() {
			const handler = (e) => {
				const ringBtn = e.target.closest("button");
				if (!ringBtn) return;
				if (ringBtn.getAttribute("aria-haspopup") !== "dialog") return;
				if (!ringBtn.querySelector("svg circle")) return;
				if (ringBtn.closest("[class*=\"WJ9_WG\"]") || ringBtn.closest("[class*=\"trajectory\"] [class*=\"toolbar\"]")) return;
				e.preventDefault();
				e.stopPropagation();
				toggleView();
			};
			document.addEventListener("click", handler, true);
			return () => {
				document.removeEventListener("click", handler, true);
			};
		}
		/**
		* Listens for the fleet:close-trajectory event and switches back to chat.
		* The trajectory view's Back button dispatches this event.
		*/
		function listenForCloseTrajectory() {
			const handler = () => {
				clickTab("");
			};
			window.addEventListener("fleet:close-trajectory", handler);
			return () => {
				window.removeEventListener("fleet:close-trajectory", handler);
			};
		}
		function apply(ctx) {
			ctx.slots.inject("conversation.composer.dock", () => ctx.slots.register({
				name: "conversation.composer.dock",
				id: "stats",
				order: 0,
				priority: -1
			}, FleetStatsLine));
			ctx.slots.inject("trajectory.context.summary", () => ctx.slots.register({
				name: "trajectory.context.summary",
				id: "nexus-context-summary"
			}, ContextSummaryRow));
			ctx.effect(() => interceptContextRing(), "fleet-ui-overrides: context ring intercept");
			ctx.effect(() => listenForCloseTrajectory(), "fleet-ui-overrides: close-trajectory listener");
			ctx.slots.inject("settings.plugins.tab", () => ctx.slots.register({
				name: "settings.plugins.tab",
				id: "nexus-plugins",
				order: 100,
				label: "Fleet Plugins"
			}, FleetPluginManager));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map