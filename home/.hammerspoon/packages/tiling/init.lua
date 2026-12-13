--- Tiling
--- Halves or full on the big screen, always full on the laptop. See README.md for the contract.
---
--- @package tiling
--- @version v1

return function(manager)
	local P = {}
	local PACKAGE_ID = "tiling"
	local MODS = { "ctrl", "alt" }
	local DEFAULT_HOTKEYS = {
		full = { MODS, "return" },
		left = { MODS, "left" },
		right = { MODS, "right" },
		up = { MODS, "up" },
		down = { MODS, "down" },
	}
	-- Apps such as terminals snap to their own size increments, so frames only match approximately.
	local TOLERANCE = 20
	-- Wait for a window to stop moving (and the mouse to be released) before making it full.
	local SETTLE_SECONDS = 0.3

	local bound_hotkeys = {}
	local window_filter = nil
	local screen_watcher = nil
	local settle_timers = {}
	local last_big_slot = {}

	local function area(screen)
		local f = screen:fullFrame()
		return f.w * f.h
	end

	local function screens()
		local laptop, big = nil, nil
		for _, screen in ipairs(hs.screen.allScreens()) do
			if (screen:name() or ""):match("^Built%-in") then
				laptop = screen
			elseif not big or area(screen) > area(big) then
				big = screen
			end
		end
		return laptop, big
	end

	local function isOn(win, screen)
		local current = win:screen()
		return screen ~= nil and current ~= nil and current:id() == screen:id()
	end

	local function eligible(win)
		return win ~= nil and win:isStandard() and win:isVisible() and not win:isFullScreen() and win:isMaximizable()
	end

	local function slotFrame(screen, slot)
		local f = screen:frame()
		local half = math.floor(f.w / 2)
		if slot == "left" then
			return hs.geometry.rect(f.x, f.y, half, f.h)
		elseif slot == "right" then
			return hs.geometry.rect(f.x + half, f.y, f.w - half, f.h)
		end
		return hs.geometry.rect(f.x, f.y, f.w, f.h)
	end

	local function near(a, b)
		return math.abs(a.x - b.x) <= TOLERANCE
			and math.abs(a.y - b.y) <= TOLERANCE
			and math.abs(a.w - b.w) <= TOLERANCE
			and math.abs(a.h - b.h) <= TOLERANCE
	end

	local function currentSlot(win, screen)
		local frame = win:frame()
		for _, slot in ipairs({ "full", "left", "right" }) do
			if near(frame, slotFrame(screen, slot)) then
				return slot
			end
		end
		return nil
	end

	local function place(win, screen, slot)
		local _, big = screens()
		if big and screen:id() == big:id() then
			last_big_slot[win:id()] = slot
		end

		local target = slotFrame(screen, slot)
		if near(win:frame(), target) then
			return
		end
		-- Moving first keeps the source screen's size limits from clamping the new frame.
		if not isOn(win, screen) then
			win:setTopLeft({ x = target.x, y = target.y })
		end
		win:setFrame(target, 0)
	end

	local function withFocusedWindow(action)
		return function()
			local win = hs.window.focusedWindow()
			if eligible(win) then
				action(win)
			end
		end
	end

	local function full(win)
		local screen = win:screen()
		if screen then
			place(win, screen, "full")
		end
	end

	local function half(slot)
		return function(win)
			local _, big = screens()
			if isOn(win, big) then
				place(win, big, slot)
			end
		end
	end

	local function up(win)
		local laptop, big = screens()
		if big and isOn(win, laptop) then
			place(win, big, last_big_slot[win:id()] or "full")
		end
	end

	local function down(win)
		local laptop, big = screens()
		if laptop and isOn(win, big) then
			last_big_slot[win:id()] = currentSlot(win, big) or last_big_slot[win:id()]
			place(win, laptop, "full")
		end
	end

	local function cancelSettle(id)
		if settle_timers[id] then
			settle_timers[id]:stop()
			settle_timers[id] = nil
		end
	end

	local function fillIfOnLaptop(win)
		local id = win:id()
		if not id then
			return
		end
		cancelSettle(id)
		settle_timers[id] = hs.timer.doAfter(SETTLE_SECONDS, function()
			settle_timers[id] = nil
			if next(hs.eventtap.checkMouseButtons()) ~= nil then
				fillIfOnLaptop(win)
				return
			end
			local laptop = screens()
			if eligible(win) and isOn(win, laptop) then
				place(win, laptop, "full")
			end
		end)
	end

	local function forget(win)
		local id = win and win:id()
		if id then
			cancelSettle(id)
			last_big_slot[id] = nil
		end
	end

	local function fillLaptopWindows()
		for _, win in ipairs(window_filter:getWindows()) do
			fillIfOnLaptop(win)
		end
	end

	function P.getHotkeySpec()
		return {
			full = { fn = withFocusedWindow(full), description = "Make Window Full" },
			left = { fn = withFocusedWindow(half("left")), description = "Big Screen Left Half" },
			right = { fn = withFocusedWindow(half("right")), description = "Big Screen Right Half" },
			up = { fn = withFocusedWindow(up), description = "Move Window to Big Screen" },
			down = { fn = withFocusedWindow(down), description = "Move Window to Laptop" },
		}
	end

	function P.start()
		local mapping = {}
		for action, default in pairs(DEFAULT_HOTKEYS) do
			mapping[action] = manager.getHotkey(PACKAGE_ID, action, default)
		end
		bound_hotkeys = manager.bindHotkeysToSpec(PACKAGE_ID, P.getHotkeySpec(), mapping)

		window_filter = hs.window.filter.new()
		window_filter:subscribe({
			[hs.window.filter.windowCreated] = fillIfOnLaptop,
			[hs.window.filter.windowMoved] = fillIfOnLaptop,
			[hs.window.filter.windowUnminimized] = fillIfOnLaptop,
			[hs.window.filter.windowDestroyed] = forget,
		})

		-- macOS moves windows off a disconnected screen after the change notification.
		screen_watcher = hs.screen.watcher.new(function()
			hs.timer.doAfter(1, function()
				if window_filter then
					fillLaptopWindows()
				end
			end)
		end)
		screen_watcher:start()

		fillLaptopWindows()
	end

	function P.stop()
		for _, hk in pairs(bound_hotkeys) do
			hk:delete()
		end
		bound_hotkeys = {}
		if screen_watcher then
			screen_watcher:stop()
			screen_watcher = nil
		end
		if window_filter then
			window_filter:unsubscribeAll()
			window_filter = nil
		end
		for id in pairs(settle_timers) do
			cancelSettle(id)
		end
		last_big_slot = {}
	end

	return P
end
