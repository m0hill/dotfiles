--- Input Switch
--- Tap Globe to toggle English (ABC) / Japanese instantly, with a HUD that
--- confirms the input source actually changed.
---
--- @package inputswitch
--- @version v1

return function(manager)
	local P = {}
	local PACKAGE_ID = "inputswitch"
	local PACKAGE_NAME = "Input Switch"

	local GLOBE_KEYCODE = 63
	-- Longer holds are treated as Globe used as a modifier, not a tap.
	local TAP_MAX_SECONDS = 0.5
	-- Kotoeri usually switches in 10-40ms; anything slower falls back to TIS.
	local VERIFY_SECONDS = 0.25
	local POLL_SECONDS = 0.01
	local FALLBACK_VERIFY_SECONDS = 0.15
	local HUD_SECONDS = 0.8
	local WATCHDOG_SECONDS = 5

	-- The JIS 英数 / かな keys are handled by Kotoeri inside the focused app, so
	-- they switch reliably where TISSelectInputSource can leave CJK input
	-- methods half-activated (menu bar says Japanese, app still types roman).
	-- かな always lands in Hiragana; once Kotoeri is active, selecting its
	-- Katakana mode through TIS is a reliable in-method mode change.
	local ENGLISH = {
		id = "com.apple.keylayout.ABC",
		keyCode = 102,
		glyph = "A",
		title = "English",
		subtitle = "ABC",
		color = { hex = "#0A84FF" },
	}
	local JAPANESE = {
		id = "com.apple.inputmethod.Kotoeri.RomajiTyping.Japanese.Katakana",
		keyCode = 104,
		glyph = "カ",
		title = "カタカナ",
		subtitle = "Japanese · Katakana",
		color = { hex = "#FF453A" },
	}
	local FAILURE_COLOR = { hex = "#FF9F0A" }

	local HUD_W, HUD_H = 260, 84
	local HUD_MARGIN = 24 -- room for the shadow inside the canvas
	local BADGE_RADIUS = 26

	local types = hs.eventtap.event.types
	local now = hs.timer.secondsSinceEpoch

	local event_tap = nil
	local watchdog = nil
	local fn_check_task = nil
	local toggle_timer = nil
	local verify_timer = nil
	local hide_timer = nil
	local hud = nil
	local generation = 0
	local globe_down_at = nil
	local globe_used = false
	local status = "stopped"

	local function isJapanese(sourceId)
		return type(sourceId) == "string" and sourceId:find("Kotoeri", 1, true) ~= nil
	end

	local function currentName()
		local sourceId = hs.keycodes.currentSourceID()
		if sourceId == JAPANESE.id then
			return JAPANESE.title
		end
		return isJapanese(sourceId) and "ひらがな" or ENGLISH.title
	end

	local function styled(text, size, weight, alpha)
		return hs.styledtext.new(text, {
			font = { name = weight, size = size },
			color = { white = 1, alpha = alpha or 1 },
			paragraphStyle = { alignment = "left", lineBreak = "clip" },
		})
	end

	local function ensureHud()
		if hud then
			return hud
		end
		local w, h = HUD_W + HUD_MARGIN * 2, HUD_H + HUD_MARGIN * 2
		local badgeX = HUD_MARGIN + 20 + BADGE_RADIUS
		local centerY = HUD_MARGIN + HUD_H / 2
		local textX = badgeX + BADGE_RADIUS + 16
		local textRight = HUD_MARGIN + HUD_W - 16
		hud = hs.canvas.new({ x = 0, y = 0, w = w, h = h })
		hud:level(hs.canvas.windowLevels.overlay)
		hud:behaviorAsLabels({ "canJoinAllSpaces", "stationary", "fullScreenAuxiliary", "ignoresCycle" })
		hud:appendElements({
			id = "panel",
			type = "rectangle",
			action = "strokeAndFill",
			frame = { x = HUD_MARGIN, y = HUD_MARGIN, w = HUD_W, h = HUD_H },
			roundedRectRadii = { xRadius = 22, yRadius = 22 },
			fillColor = { red = 0.11, green = 0.11, blue = 0.12, alpha = 0.92 },
			strokeColor = { white = 1, alpha = 0.12 },
			strokeWidth = 1,
			withShadow = true,
			shadow = { blurRadius = 18, color = { alpha = 0.45 }, offset = { h = -4, w = 0 } },
		}, {
			id = "badge",
			type = "circle",
			action = "fill",
			center = { x = badgeX, y = centerY },
			radius = BADGE_RADIUS,
			fillColor = ENGLISH.color,
		}, {
			id = "glyph",
			type = "text",
			frame = { x = badgeX - BADGE_RADIUS, y = centerY - 19, w = BADGE_RADIUS * 2, h = 40 },
			text = "",
			textAlignment = "center",
		}, {
			id = "title",
			type = "text",
			frame = { x = textX, y = centerY - 25, w = textRight - textX, h = 30 },
			text = "",
		}, {
			id = "subtitle",
			type = "text",
			frame = { x = textX, y = centerY + 5, w = textRight - textX, h = 20 },
			text = "",
		})
		return hud
	end

	local function showHud(view)
		local canvas = ensureHud()
		canvas["badge"].fillColor = view.color
		canvas["glyph"].text = hs.styledtext.new(view.glyph, {
			font = { name = ".AppleSystemUIFontBold", size = 26 },
			color = { white = 1 },
			paragraphStyle = { alignment = "center" },
		})
		canvas["title"].text = styled(view.title, 22, ".AppleSystemUIFontBold")
		canvas["subtitle"].text = styled(view.subtitle, 13, ".AppleSystemUIFont", 0.6)

		local frame = hs.screen.mainScreen():frame()
		local size = canvas:size()
		canvas:topLeft({
			x = frame.x + (frame.w - size.w) / 2,
			y = frame.y + frame.h * 0.8 - size.h / 2,
		})

		if hide_timer then
			hide_timer:stop()
		end
		canvas:show()
		hide_timer = hs.timer.doAfter(HUD_SECONDS, function()
			hide_timer = nil
			if hud then
				hud:hide(0.2)
			end
		end)
	end

	local function postKey(keyCode)
		hs.eventtap.event.newKeyEvent({}, keyCode, true):post()
		hs.eventtap.event.newKeyEvent({}, keyCode, false):post()
	end

	local function reportFailure(target)
		status = "switch failed"
		manager.log(PACKAGE_ID, "Input source stayed " .. tostring(hs.keycodes.currentSourceID()))
		showHud({
			glyph = "!",
			title = "Didn't switch",
			subtitle = hs.eventtap.isSecureInputEnabled() and "Password field blocks it" or "Still " .. currentName(),
			color = FAILURE_COLOR,
		})
	end

	local function switchTo(target)
		generation = generation + 1
		local gen = generation
		if verify_timer then
			verify_timer:stop()
		end

		showHud(target)
		postKey(target.keyCode)

		local started = now()
		local modeSelected = false
		verify_timer = hs.timer.doEvery(POLL_SECONDS, function()
			if gen ~= generation then
				return
			end
			local current = hs.keycodes.currentSourceID()
			if current == target.id then
				verify_timer:stop()
				verify_timer = nil
				status = "on · " .. target.title
				return
			end
			-- Kotoeri is active but in another mode (Hiragana): pick the target mode.
			if not modeSelected and isJapanese(current) and isJapanese(target.id) then
				modeSelected = true
				hs.keycodes.currentSourceID(target.id)
				return
			end
			if now() - started < VERIFY_SECONDS then
				return
			end
			verify_timer:stop()
			hs.keycodes.currentSourceID(target.id)
			verify_timer = hs.timer.doAfter(FALLBACK_VERIFY_SECONDS, function()
				verify_timer = nil
				if gen ~= generation then
					return
				end
				if hs.keycodes.currentSourceID() == target.id then
					status = "on · " .. target.title
				else
					reportFailure(target)
				end
			end)
		end)
	end

	local function toggle()
		switchTo(isJapanese(hs.keycodes.currentSourceID()) and ENGLISH or JAPANESE)
	end

	local function handleEvent(event)
		local eventType = event:getType()
		if eventType ~= types.flagsChanged or event:getKeyCode() ~= GLOBE_KEYCODE then
			-- Any other key or modifier while Globe is held makes it a modifier.
			if globe_down_at then
				globe_used = true
			end
			return false
		end

		local flags = event:getFlags()
		if flags.fn then
			globe_down_at = now()
			globe_used = flags.cmd or flags.alt or flags.ctrl or flags.shift or false
			return false
		end

		local tapped = globe_down_at ~= nil and not globe_used and now() - globe_down_at <= TAP_MAX_SECONDS
		globe_down_at = nil
		if tapped then
			-- Post the switch key after the Globe release has left the tap.
			toggle_timer = hs.timer.doAfter(0, function()
				toggle_timer = nil
				toggle()
			end)
		end
		return false
	end

	local function checkSystemGlobeAction()
		fn_check_task = hs.task.new("/usr/bin/defaults", function(exitCode, stdout)
			fn_check_task = nil
			if not event_tap then
				return
			end
			local value = exitCode == 0 and stdout:match("^%s*(%d+)") or nil
			if value ~= "0" then
				manager.notify(
					PACKAGE_NAME,
					"macOS is also handling Globe taps. Set System Settings → Keyboard → “Press 🌐 key to” → Do Nothing.",
					{ withdrawAfter = 8 }
				)
			end
		end, { "read", "com.apple.HIToolbox", "AppleFnUsageType" })
		fn_check_task:start()
	end

	function P.start()
		P.stop()
		event_tap = hs.eventtap.new({ types.flagsChanged, types.keyDown }, function(event)
			local ok, consumedOrErr = pcall(handleEvent, event)
			if not ok then
				manager.log(PACKAGE_ID, "Globe handler failed: " .. tostring(consumedOrErr))
				return false
			end
			return consumedOrErr
		end)
		if not event_tap then
			status = "error"
			manager.notifyError(PACKAGE_NAME, "Could not create the Globe key event tap")
			return
		end
		event_tap:start()
		-- macOS silently disables taps that time out (e.g. while Hammerspoon is busy).
		watchdog = hs.timer.doEvery(WATCHDOG_SECONDS, function()
			if event_tap and not event_tap:isEnabled() then
				manager.log(PACKAGE_ID, "Globe event tap was disabled; restarting it")
				event_tap:start()
			end
		end)
		status = "on · " .. currentName()
		checkSystemGlobeAction()
	end

	function P.stop()
		generation = generation + 1
		for _, timer in pairs({ watchdog, toggle_timer, verify_timer, hide_timer }) do
			timer:stop()
		end
		watchdog, toggle_timer, verify_timer, hide_timer = nil, nil, nil, nil
		if fn_check_task then
			fn_check_task:terminate()
			fn_check_task = nil
		end
		if event_tap then
			event_tap:stop()
			event_tap = nil
		end
		if hud then
			hud:delete()
			hud = nil
		end
		globe_down_at = nil
		globe_used = false
		status = "stopped"
	end

	function P.getStatus()
		return status
	end

	-- Exposed for manual checks from the Hammerspoon console.
	P.toggle = toggle

	return P
end
