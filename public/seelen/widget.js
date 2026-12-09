// node_modules/@tauri-apps/api/external/tslib/tslib.es6.js
function e(e, t, n, r) {
	if (n === "a" && !r) throw TypeError("Private accessor was defined without a getter");
	if (typeof t == "function" ? e !== t || !r : !t.has(e)) throw TypeError("Cannot read private member from an object whose class did not declare it");
	return n === "m" ? r : n === "a" ? r.call(e) : r ? r.value : t.get(e);
}
function t(e, t, n, r, i) {
	if (r === "m") throw TypeError("Private method is not writable");
	if (r === "a" && !i) throw TypeError("Private accessor was defined without a setter");
	if (typeof t == "function" ? e !== t || !i : !t.has(e)) throw TypeError("Cannot write private member to an object whose class did not declare it");
	return r === "a" ? i.call(e, n) : i ? i.value = n : t.set(e, n), n;
}
// node_modules/@tauri-apps/api/core.js
var n, r = "__TAURI_TO_IPC_KEY__";
function i(e, t = !1) {
	return window.__TAURI_INTERNALS__.transformCallback(e, t);
}
async function a(e, t = {}, n) {
	return window.__TAURI_INTERNALS__.invoke(e, t, n);
}
var o = class {
	get rid() {
		return e(this, n, "f");
	}
	constructor(e) {
		n.set(this, void 0), t(this, n, e, "f");
	}
	async close() {
		return a("plugin:resources|close", { rid: this.rid });
	}
	async [(n = /* @__PURE__ */ new WeakMap(), Symbol.asyncDispose)]() {
		await this.close();
	}
}, s;
(function(e) {
	e.WINDOW_RESIZED = "tauri://resize", e.WINDOW_MOVED = "tauri://move", e.WINDOW_CLOSE_REQUESTED = "tauri://close-requested", e.WINDOW_DESTROYED = "tauri://destroyed", e.WINDOW_FOCUS = "tauri://focus", e.WINDOW_BLUR = "tauri://blur", e.WINDOW_SCALE_FACTOR_CHANGED = "tauri://scale-change", e.WINDOW_THEME_CHANGED = "tauri://theme-changed", e.WINDOW_CREATED = "tauri://window-created", e.WINDOW_SUSPENDED = "tauri://suspended", e.WINDOW_RESUMED = "tauri://resumed", e.WEBVIEW_CREATED = "tauri://webview-created", e.DRAG_ENTER = "tauri://drag-enter", e.DRAG_OVER = "tauri://drag-over", e.DRAG_DROP = "tauri://drag-drop", e.DRAG_LEAVE = "tauri://drag-leave";
})(s ||= {});
async function c(e, t) {
	window.__TAURI_EVENT_PLUGIN_INTERNALS__.unregisterListener(e, t), await a("plugin:event|unlisten", {
		event: e,
		eventId: t
	});
}
async function l(e, t, n) {
	return a("plugin:event|listen", {
		event: e,
		target: typeof n?.target == "string" ? {
			kind: "AnyLabel",
			label: n.target
		} : n?.target ?? { kind: "Any" },
		handler: i(t)
	}).then((t) => async () => c(e, t));
}
async function u(e, t, n) {
	return l(e, (n) => {
		c(e, n.id), t(n);
	}, n);
}
async function d(e, t) {
	await a("plugin:event|emit", {
		event: e,
		payload: t
	});
}
async function f(e, t, n) {
	await a("plugin:event|emit_to", {
		target: typeof e == "string" ? {
			kind: "AnyLabel",
			label: e
		} : e,
		event: t,
		payload: n
	});
}
// node_modules/@seelen-ui/lib/dist/esm/gen/handlers/commands.js
var p;
(function(e) {
	e.StateGetVirtualDesktops = "get_virtual_desktops", e.SwitchWorkspace = "switch_workspace", e.CreateWorkspace = "create_workspace", e.CreateWorkspaceRow = "create_workspace_row", e.DestroyWorkspace = "destroy_workspace", e.RenameWorkspace = "rename_workspace", e.MoveWindowToWorkspace = "move_window_to_workspace", e.WallpaperNext = "wallpaper_next", e.WallpaperPrev = "wallpaper_prev", e.WallpaperSaveThumbnail = "wallpaper_save_thumbnail", e.SetAsWallpaper = "set_as_wallpaper", e.LogFromWebview = "log_from_webview", e.OpenFile = "open_file", e.SelectFileOnExplorer = "select_file_on_explorer", e.Run = "run", e.AppExit = "app_exit", e.AppRestart = "app_restart", e.IsDevMode = "is_dev_mode", e.IsAppxPackage = "is_appx_package", e.HasFixedRuntime = "has_fixed_runtime", e.GetFocusedApp = "get_focused_app", e.GetMousePosition = "get_mouse_position", e.GetKeyState = "get_key_state", e.GetUserEnvs = "get_user_envs", e.ShowStartMenu = "show_start_menu", e.GetIcon = "get_icon", e.ShowDesktop = "show_desktop", e.RequestToUserInputShortcut = "request_to_user_input_shortcut", e.CheckForUpdates = "check_for_updates", e.InstallLastAvailableUpdate = "install_last_available_update", e.SystemGetMonitors = "get_connected_monitors", e.SetMonitorHdr = "set_monitor_hdr", e.SetMonitorBrightness = "set_monitor_brightness", e.SystemGetColors = "get_system_colors", e.SystemSetAccentColor = "set_system_accent_color", e.SystemGetDarkMode = "get_system_dark_mode", e.SystemSetDarkMode = "set_system_dark_mode", e.SystemEnumSettings = "enum_system_settings", e.SystemGetNightLightSettings = "get_system_night_light_settings", e.SystemGetNightLightEnabled = "get_system_night_light_enabled", e.SystemSetNightLightEnabled = "set_system_night_light_enabled", e.SystemSetNightLightColorTemperature = "set_system_night_light_color_temperature", e.SystemGetLanguages = "get_system_languages", e.SystemSetKeyboardLayout = "set_system_keyboard_layout", e.SystemGetImeState = "get_ime_state", e.RegisterAppBar = "register_app_bar", e.UnregisterAppBar = "unregister_app_bar", e.StateGetDefaultSettings = "state_get_default_settings", e.StateGetDefaultMonitorSettings = "state_get_default_monitor_settings", e.StateGetDefaultWallpaperSettings = "state_get_default_wallpaper_settings", e.SetAutoStart = "set_auto_start", e.GetAutoStartStatus = "get_auto_start_status", e.RemoveResource = "remove_resource", e.StateGetWegItems = "state_get_weg_items", e.StateWriteWegItems = "state_write_weg_items", e.StateGetToolbarItems = "state_get_toolbar_items", e.StateWriteToolbarItems = "state_write_toolbar_items", e.StateGetSettings = "state_get_settings", e.StateWriteSettings = "state_write_settings", e.StateGetSettingsByApp = "state_get_settings_by_app", e.StateGetThemes = "state_get_themes", e.StateGetPlugins = "state_get_plugins", e.StateGetWidgets = "state_get_widgets", e.StateGetIconPacks = "state_get_icon_packs", e.StateGetWallpapers = "state_get_wallpapers", e.StateGetSystemShortcuts = "state_get_system_shortcuts", e.StateSetCustomIconPack = "state_add_icon_to_custom_icon_pack", e.StateDeleteCachedIcons = "state_delete_cached_icons", e.RegisterUserCustomAppIcon = "register_user_custom_app_icon", e.DeleteUserCustomAppIcon = "delete_user_custom_app_icon", e.StateRequestWallpaperAddition = "state_request_wallpaper_addition", e.StateGetPerformanceMode = "state_get_performance_mode", e.DebugGetWidgetsStatuses = "debug_get_widgets_statuses", e.DebugOpenDevTools = "debug_open_dev_tools", e.TriggerWidget = "trigger_widget", e.TriggerContextMenu = "trigger_context_menu", e.TriggerDialog = "trigger_dialog", e.SetCurrentWidgetStatus = "set_current_widget_status", e.GetSelfWindowId = "get_self_window_handle", e.NormalizeSelfDevicePixelRatio = "normalize_self_device_pixel_ratio", e.SetSelfPosition = "set_self_position", e.SetSelfZOrder = "set_self_z_order", e.RequestFocus = "request_focus", e.WriteFile = "write_data_file", e.ReadFile = "read_data_file", e.GetWidgetPermissions = "get_widget_permissions", e.SetWidgetPermissions = "set_widget_permissions", e.GetUser = "get_user", e.GetUserFolderContent = "get_user_folder_content", e.GetUserAppWindows = "get_user_app_windows", e.GetUserAppWindowsPreviews = "get_user_app_windows_previews", e.GetUserAppWindowsColors = "get_user_app_windows_colors", e.UpdateWindowPreviews = "update_window_previews", e.ClearWindowPreviews = "clear_window_previews", e.GetMediaDevices = "get_media_devices", e.GetMediaSessions = "get_media_sessions", e.MediaPrev = "media_prev", e.MediaTogglePlayPause = "media_toggle_play_pause", e.MediaNext = "media_next", e.MediaSeek = "media_seek", e.SetVolumeLevel = "set_volume_level", e.MediaToggleMute = "media_toggle_mute", e.MediaSetDefaultDevice = "media_set_default_device", e.GetMediaWaveform = "get_media_waveform", e.GetSelfToken = "get_self_token", e.GetPowerStatus = "get_power_status", e.GetPowerMode = "get_power_mode", e.GetBatteries = "get_batteries", e.LogOut = "log_out", e.Suspend = "suspend", e.Hibernate = "hibernate", e.HasPendingOsUpdates = "has_pending_os_updates", e.Restart = "restart", e.Shutdown = "shutdown", e.Lock = "lock", e.WegCloseApp = "weg_close_app", e.WegKillApp = "weg_kill_app", e.WegToggleWindowState = "weg_toggle_window_state", e.WegPinItem = "weg_pin_item", e.WegImportPinnedTaskbarItems = "weg_import_pinned_taskbar_items", e.WmGetRenderTree = "wm_get_render_tree", e.SetAppWindowsPositions = "set_app_windows_positions", e.WmSetStackActiveWindow = "wm_set_stack_active_window", e.WlanScan = "wlan_scan", e.WlanConnect = "wlan_connect", e.WlanDisconnect = "wlan_disconnect", e.WlanForget = "wlan_forget", e.GetNetworkAdapters = "get_network_adapters", e.GetNetworkInternetConnection = "get_network_internet_connection", e.GetNetworkHotspot = "get_network_hotspot", e.SetNetworkHotspotState = "set_network_hotspot_state", e.GetSystemTrayIcons = "get_system_tray_icons", e.SendSystemTrayIconAction = "send_system_tray_icon_action", e.SetSystemTrayIconPromoted = "set_system_tray_icon_promoted", e.SetSystemTrayIconsOrder = "set_system_tray_icons_order", e.GetNotifications = "get_notifications", e.NotificationsClose = "notifications_close", e.NotificationsCloseAll = "notifications_close_all", e.ActivateNotification = "activate_notification", e.GetRadios = "get_radios", e.SetRadioState = "set_radios_state", e.GetSystemDisks = "get_system_disks", e.GetSystemNetwork = "get_system_network", e.GetSystemMemory = "get_system_memory", e.GetSystemCores = "get_system_cores", e.GetSystemGpus = "get_system_gpus", e.GetBluetoothDevices = "get_bluetooth_devices", e.StartBluetoothScanning = "start_bluetooth_scanning", e.StopBluetoothScanning = "stop_bluetooth_scanning", e.RequestPairBluetoothDevice = "request_pair_bluetooth_device", e.ConfirmBluetoothDevicePairing = "confirm_bluetooth_device_pairing", e.DisconnectBluetoothDevice = "disconnect_bluetooth_device", e.ConnectBluetoothDevice = "connect_bluetooth_device", e.ForgetBluetoothDevice = "forget_bluetooth_device", e.GetStartMenuItems = "get_start_menu_items", e.GetNativeStartMenu = "get_native_start_menu", e.GetTrashBinInfo = "get_trash_bin_info", e.TrashBinEmpty = "trash_bin_empty", e.GetSeelenSession = "get_seelen_session", e.SeelenLogin = "seelen_login", e.SeelenLogout = "seelen_logout", e.GetBackupStatus = "get_backup_status", e.ClipboardGetData = "clipboard_get_data", e.ClipboardDeleteEntry = "clipboard_delete_entry", e.ClipboardClearHistory = "clipboard_clear_history", e.ClipboardSetContent = "clipboard_set_content", e.ClipboardPaste = "clipboard_paste", e.ClipboardPinEntry = "clipboard_pin_entry", e.ClipboardUnpinEntry = "clipboard_unpin_entry", e.GetFonts = "get_fonts", e.GetFocusAssist = "get_focus_assist", e.SetFocusAssist = "set_focus_assist", e.GetNotificationsMode = "get_notifications_mode", e.SetNotificationsMode = "set_notifications_mode";
})(p ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/handlers/events.js
var m;
(function(e) {
	e.VirtualDesktopsChanged = "virtual-desktops::changed", e.GlobalFocusChanged = "global-focus-changed", e.GlobalMouseMove = "global-mouse-move", e.SystemMonitorsChanged = "system::monitors-changed", e.SystemLanguagesChanged = "system::languages-changed", e.SystemImeStateChanged = "system::ime-state-changed", e.UserChanged = "user-changed", e.UserFolderChanged = "user::known-folder-changed", e.UserAppWindowsChanged = "user::windows-changed", e.UserAppWindowsPreviewsChanged = "user::windows-previews-changed", e.UserAppWindowsColorsChanged = "user::windows-colors-changed", e.MediaSessions = "media-sessions", e.MediaDevices = "media::devices", e.MediaInputs = "media-inputs", e.MediaOutputs = "media-outputs", e.MediaWaveform = "media::waveform", e.NetworkAdapters = "network-adapters", e.NetworkInternetConnection = "network-internet-connection", e.NetworkWlanScanned = "wlan-scanned", e.NetworkHotspotChanged = "network-hotspot-changed", e.PowerStatus = "power-status", e.PowerMode = "power-mode", e.BatteriesStatus = "batteries-status", e.ColorsChanged = "colors-changed", e.DarkModeChanged = "dark-mode-changed", e.SystemFontsChanged = "system::fonts-changed", e.WMSetReservation = "wm::set-reservation", e.WMForceRetiling = "wm::force-retiling", e.WMTreeChanged = "wm::tree-changed", e.StateSettingsChanged = "settings-changed", e.StateThemesChanged = "themes", e.StateIconPacksChanged = "icon-packs", e.StatePluginsChanged = "plugins-changed", e.StateWidgetsChanged = "widgets-changed", e.WidgetPermissionsChanged = "widget::permissions-changed", e.StateWallpapersChanged = "UserResources::wallpapers-changed", e.SystemTrayChanged = "system-tray::changed", e.StatePerformanceModeChanged = "state::performance-mode-changed", e.WidgetTriggered = "widget::triggered", e.RadiosChanged = "radio::changed", e.SystemDisksChanged = "system::disks-changed", e.SystemNetworkChanged = "system::network-changed", e.SystemMemoryChanged = "system::memory-changed", e.SystemCoresChanged = "system::cores-changed", e.SystemGpusChanged = "system::gpus-changed", e.BluetoothDevicesChanged = "bluetooth-devices-changed", e.StartMenuItemsChanged = "start-menu::items-changed", e.WegAddItem = "weg::add-item", e.WegItemsChanged = "weg::items-changed", e.TrashBinChanged = "trash-bin::changed", e.SeelenSessionChanged = "session::changed", e.SeelenBackupStatusChanged = "backup::status-changed", e.ClipboardDataChanged = "clipboard::data-changed", e.FocusAssistChanged = "focus-assist::changed", e.NotificationsModeChanged = "notifications::mode-changed", e.Notifications = "notifications", e.PluginEnabled = "plugin::enabled", e.ShortcutsPaused = "shortcuts::paused", e.WidgetDebugInfoChanged = "widget::debug-info-changed";
})(m ||= {});
// node_modules/@seelen-ui/lib/dist/esm/src/handlers/events_channel.js
var h = 250, ee = 5e3, te = Symbol.for("@seelen-ui/lib/events-channel"), ne = class {
	#e = null;
	#t = !1;
	#n = null;
	#r = h;
	#i = null;
	#a = 1;
	#o = /* @__PURE__ */ new Map();
	#s = /* @__PURE__ */ new Map();
	#c = /* @__PURE__ */ new Map();
	async subscribe(e, t) {
		let n = this.#o.get(e);
		n || (n = /* @__PURE__ */ new Map(), this.#o.set(e, n));
		let r = this.#a++;
		n.set(r, t);
		let i = this.#s.get(e);
		return i || (i = re(), this.#s.set(e, i), this.#u(e, i), this.#f()), await i.ready, () => this.#l(e, r);
	}
	#l(e, t) {
		let n = this.#o.get(e);
		!n?.delete(t) || n.size > 0 || (this.#o.delete(e), this.#s.delete(e), this.#d({
			type: "unsubscribe",
			event: e
		}));
	}
	#u(e, t) {
		if (this.#d({
			type: "subscribe",
			event: e
		})) {
			let n = this.#c.get(e);
			n || (n = [], this.#c.set(e, n)), n.push(t.resolve);
		}
	}
	#d(e) {
		return this.#e?.readyState === WebSocket.OPEN && (this.#e.send(JSON.stringify(e)), !0);
	}
	async #f() {
		if (!(this.#e || this.#t)) {
			this.#t = !0;
			try {
				this.#n ??= a(p.GetSelfToken);
				let { token: e, endpoint: t } = await this.#n, n = new WebSocket(`${t}?token=${encodeURIComponent(e)}`);
				n.onopen = () => this.#p(), n.onmessage = (e) => this.#m(e.data), n.onclose = () => this.#h(n), this.#e = n;
			} catch (e) {
				console.error("Failed to connect to the events channel:", e), this.#n = null, this.#g();
			} finally {
				this.#t = !1;
			}
		}
	}
	#p() {
		this.#r = h;
		for (let [e, t] of this.#s) this.#u(e, t);
	}
	#m(e) {
		let t;
		try {
			t = JSON.parse(e);
		} catch {
			return;
		}
		if (t.type === "ack") {
			this.#c.get(t.event)?.shift()?.();
			return;
		}
		let n = this.#o.get(t.event);
		if (n) for (let [e, r] of n) try {
			r({
				event: t.event,
				id: e,
				payload: t.payload
			});
		} catch (e) {
			console.error(`Error on listener of ${t.event}:`, e);
		}
	}
	#h(e) {
		this.#e === e && (this.#e = null, this.#g());
	}
	#g() {
		this.#c.clear();
		for (let e of this.#s.values()) e.resolve();
		this.#o.size === 0 || this.#i || (this.#i = setTimeout(() => {
			this.#i = null, this.#f();
		}, this.#r), this.#r = Math.min(this.#r * 2, ee));
	}
};
function re() {
	let e;
	return {
		ready: new Promise((t) => e = t),
		resolve: e
	};
}
function ie() {
	let e = globalThis;
	return e[te] ??= new ne();
}
// node_modules/@seelen-ui/lib/dist/esm/src/handlers/mod.js
function g(...e) {
	let [t, n] = e;
	return a(t, n);
}
function _(e, t) {
	return ie().subscribe(e, t);
}
// node_modules/@seelen-ui/lib/dist/esm/src/utils/List.js
var ae = class {
	inner;
	constructor(e) {
		if (this.inner = e, !e) throw Error("The inner array cannot be null or undefined.");
		if (!Array.isArray(e)) throw Error("The inner array must be an array.");
	}
	[Symbol.iterator]() {
		return this.inner[Symbol.iterator]();
	}
	get length() {
		return this.inner.length;
	}
	asArray() {
		return this.inner;
	}
	all() {
		return [...this.inner];
	}
};
// node_modules/@seelen-ui/lib/dist/esm/src/utils/State.js
async function oe(e, t, n) {
	return new e(await a(t, n));
}
function se(e, t, n, r) {
	return l(n, (n) => {
		e(new t(n.payload));
	}, r);
}
// node_modules/@seelen-ui/lib/dist/esm/gen/types/AdapterStatus.js
var ce;
(function(e) {
	e.up = "up", e.down = "down";
})(ce ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/Alignment.js
var v;
(function(e) {
	e.Start = "Start", e.Center = "Center", e.End = "End";
})(v ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/AppBarEdge.js
var le;
(function(e) {
	e.Top = "Top", e.Left = "Left", e.Bottom = "Bottom", e.Right = "Right";
})(le ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/AppExtraFlag.js
var ue;
(function(e) {
	e.NoInteractive = "NoInteractive", e.WmFloat = "WmFloat", e.WmForce = "WmForce", e.WmUnmanage = "WmUnmanage", e.VdPinned = "VdPinned", e.Unknown = "Unknown";
})(ue ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/AppIdentifierType.js
var de;
(function(e) {
	e.Exe = "Exe", e.Class = "Class", e.Title = "Title", e.Path = "Path";
})(de ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/BadgeGlyph.js
var fe;
(function(e) {
	e.None = "None", e.Activity = "Activity", e.Alarm = "Alarm", e.Alert = "Alert", e.Attention = "Attention", e.Available = "Available", e.Away = "Away", e.Busy = "Busy", e.Error = "Error", e.NewMessage = "NewMessage", e.Paused = "Paused", e.Playing = "Playing", e.Unavailable = "Unavailable", e.Unknown = "Unknown";
})(fe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/CanvasSize.js
var pe;
(function(e) {
	e.Small = "Small", e.Medium = "Medium", e.Large = "Large";
})(pe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/Comparator.js
var me;
(function(e) {
	e.eq = "eq", e.ne = "ne", e.lt = "lt", e.le = "le", e.gt = "gt", e.ge = "ge";
})(me ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/FancyToolbarSide.js
var he;
(function(e) {
	e.Top = "Top", e.Bottom = "Bottom";
})(he ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/FolderType.js
var ge;
(function(e) {
	e.Recent = "Recent", e.Desktop = "Desktop", e.Downloads = "Downloads", e.Documents = "Documents", e.Music = "Music", e.Pictures = "Pictures", e.Videos = "Videos";
})(ge ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/HideMode.js
var _e;
(function(e) {
	e.Never = "Never", e.Always = "Always", e.OnOverlap = "OnOverlap";
})(_e ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/HotspotState.js
var ve;
(function(e) {
	e.unknown = "unknown", e.on = "on", e.off = "off", e.inTransition = "inTransition";
})(ve ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/MatchingStrategy.js
var ye;
(function(e) {
	e.Equals = "Equals", e.StartsWith = "StartsWith", e.EndsWith = "EndsWith", e.Contains = "Contains", e.Regex = "Regex";
})(ye ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/MediaDeviceType.js
var be;
(function(e) {
	e.input = "input", e.output = "output";
})(be ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/MixBlendMode.js
var xe;
(function(e) {
	e.normal = "normal", e.multiply = "multiply", e.screen = "screen", e.overlay = "overlay", e.darken = "darken", e.lighten = "lighten", e["color-dodge"] = "color-dodge", e["color-burn"] = "color-burn", e["hard-light"] = "hard-light", e["soft-light"] = "soft-light", e.difference = "difference", e.exclusion = "exclusion", e.hue = "hue", e.saturation = "saturation", e.color = "color", e.luminosity = "luminosity", e["plus-darker"] = "plus-darker", e["plus-lighter"] = "plus-lighter";
})(xe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/MultimonitorBehaviour.js
var Se;
(function(e) {
	e.PerMonitor = "PerMonitor", e.Extend = "Extend";
})(Se ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/NotificationsMode.js
var Ce;
(function(e) {
	e.All = "All", e.PriorityOnly = "PriorityOnly", e.AlarmsOnly = "AlarmsOnly";
})(Ce ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ObjectFit.js
var we;
(function(e) {
	e.fill = "fill", e.contain = "contain", e.cover = "cover";
})(we ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ObjectPosition.js
var Te;
(function(e) {
	e.top = "top", e.center = "center", e.bottom = "bottom", e.left = "left", e.right = "right";
})(Te ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/OldWegItemSubtype.js
var Ee;
(function(e) {
	e.File = "File", e.Folder = "Folder", e.App = "App", e.UnknownV2_1_6 = "UnknownV2_1_6";
})(Ee ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/Operand.js
var De;
(function(e) {
	e["tiling-windows"] = "tiling-windows", e["is-reindexing"] = "is-reindexing";
})(De ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/PerformanceMode.js
var Oe;
(function(e) {
	e.Disabled = "Disabled", e.Minimal = "Minimal", e.Extreme = "Extreme";
})(Oe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/PlaybackSpeed.js
var ke;
(function(e) {
	e.xDot25 = "xDot25", e.xDot5 = "xDot5", e.xDot75 = "xDot75", e.x1 = "x1", e.x1Dot25 = "x1Dot25", e.x1Dot5 = "x1Dot5", e.x1Dot75 = "x1Dot75", e.x2 = "x2";
})(ke ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/PowerMode.js
var Ae;
(function(e) {
	e.BatterySaver = "BatterySaver", e.BetterBattery = "BetterBattery", e.Balanced = "Balanced", e.HighPerformance = "HighPerformance", e.MaxPerformance = "MaxPerformance", e.GameMode = "GameMode", e.MixedReality = "MixedReality", e.Unknown = "Unknown";
})(Ae ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/RadioDeviceKind.js
var je;
(function(e) {
	e.Other = "Other", e.WiFi = "WiFi", e.MobileBroadband = "MobileBroadband", e.Bluetooth = "Bluetooth", e.FM = "FM";
})(je ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ResourceAttribute.js
var Me;
(function(e) {
	e.NotWorking = "NotWorking", e.StaffLiked = "StaffLiked", e.Promoted = "Promoted";
})(Me ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ResourceKind.js
var Ne;
(function(e) {
	e.Theme = "Theme", e.IconPack = "IconPack", e.Widget = "Widget", e.Plugin = "Plugin", e.Wallpaper = "Wallpaper", e.SoundPack = "SoundPack";
})(Ne ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ResourceStatus.js
var Pe;
(function(e) {
	e.Draft = "Draft", e.Reviewing = "Reviewing", e.Rejected = "Rejected", e.Published = "Published", e.Deleted = "Deleted";
})(Pe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/SeelenWegMode.js
var Fe;
(function(e) {
	e.FullWidth = "FullWidth", e.MinContent = "MinContent";
})(Fe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/SeelenWegSide.js
var Ie;
(function(e) {
	e.Left = "Left", e.Right = "Right", e.Top = "Top", e.Bottom = "Bottom";
})(Ie ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/StartOfWeek.js
var Le;
(function(e) {
	e.Monday = "Monday", e.Sunday = "Sunday", e.Saturday = "Saturday";
})(Le ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/SystemSettingKind.js
var Re;
(function(e) {
	e.Settings = "Settings", e.ControlPanel = "ControlPanel";
})(Re ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/SystrayIconAction.js
var ze;
(function(e) {
	e.HoverEnter = "HoverEnter", e.HoverLeave = "HoverLeave", e.HoverMove = "HoverMove", e.LeftClick = "LeftClick", e.RightClick = "RightClick", e.MiddleClick = "MiddleClick", e.LeftDoubleClick = "LeftDoubleClick";
})(ze ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionActivationType.js
var Be;
(function(e) {
	e.Foreground = "Foreground", e.Background = "Background", e.Protocol = "Protocol", e.System = "System", e.Unknown = "Unknown";
})(Be ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionAfterActivationBehavior.js
var Ve;
(function(e) {
	e.Default = "Default", e.PendingUpdate = "PendingUpdate", e.Unknown = "Unknown";
})(Ve ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionButtonStyle.js
var He;
(function(e) {
	e.Sucess = "Sucess", e.Critical = "Critical", e.Unknown = "Unknown";
})(He ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastActionPlacement.js
var Ue;
(function(e) {
	e.ContextMenu = "ContextMenu", e.Unknown = "Unknown";
})(Ue ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastDuration.js
var We;
(function(e) {
	e.Short = "Short", e.Long = "Long", e.Unknown = "Unknown";
})(We ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastImageCropType.js
var Ge;
(function(e) {
	e.Circle = "Circle", e.Unknown = "Unknown";
})(Ge ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastInputType.js
var Ke;
(function(e) {
	e.Text = "Text", e.Selection = "Selection", e.Unknown = "Unknown";
})(Ke ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ToastTemplateType.js
var qe;
(function(e) {
	e.ToastImageAndText01 = "ToastImageAndText01", e.ToastImageAndText02 = "ToastImageAndText02", e.ToastImageAndText03 = "ToastImageAndText03", e.ToastImageAndText04 = "ToastImageAndText04", e.ToastText01 = "ToastText01", e.ToastText02 = "ToastText02", e.ToastText03 = "ToastText03", e.ToastText04 = "ToastText04", e.ToastGeneric = "ToastGeneric", e.Unknown = "Unknown";
})(qe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/TriggerSource.js
var Je;
(function(e) {
	e.Click = "Click", e.Hover = "Hover";
})(Je ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmNodeKind.js
var Ye;
(function(e) {
	e.Leaf = "Leaf", e.Stack = "Stack", e.Vertical = "Vertical", e.Horizontal = "Horizontal";
})(Ye ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmNodeLifetime.js
var Xe;
(function(e) {
	e.Temporal = "Temporal", e.Permanent = "Permanent";
})(Xe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmReservation.js
var Ze;
(function(e) {
	e.Left = "Left", e.Right = "Right", e.Top = "Top", e.Bottom = "Bottom", e.Stack = "Stack", e.Float = "Float";
})(Ze ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/TwmStackPolicy.js
var Qe;
(function(e) {
	e.Manual = "Manual", e.AutoWhenOverflow = "AutoWhenOverflow", e.Auto = "Auto";
})(Qe ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/UpdateChannel.js
var $e;
(function(e) {
	e.Release = "Release", e.Beta = "Beta", e.Nightly = "Nightly";
})($e ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WallpaperKind.js
var et;
(function(e) {
	e.Image = "Image", e.Video = "Video", e.Layered = "Layered", e.MediaPlayer = "MediaPlayer", e.Unsupported = "Unsupported";
})(et ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegAttentionReveal.js
var tt;
(function(e) {
	e.Never = "Never", e.WhileFlashing = "WhileFlashing", e.UntilActivated = "UntilActivated";
})(tt ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegMiddleClickAction.js
var nt;
(function(e) {
	e.CloseApp = "CloseApp", e.OpenNewInstance = "OpenNewInstance";
})(nt ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegPinnedItemsVisibility.js
var rt;
(function(e) {
	e.Always = "Always", e.WhenPrimary = "WhenPrimary";
})(rt ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WegTemporalItemsVisibility.js
var it;
(function(e) {
	e.All = "All", e.OnMonitor = "OnMonitor", e.OnWorkspace = "OnWorkspace";
})(it ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetInstanceMode.js
var at;
(function(e) {
	e.Single = "Single", e.Multiple = "Multiple", e.ReplicaByMonitor = "ReplicaByMonitor";
})(at ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetLoader.js
var ot;
(function(e) {
	e.Legacy = "Legacy", e.InternalReact = "InternalReact", e.Internal = "Internal", e.ThirdParty = "ThirdParty";
})(ot ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetPreset.js
var y;
(function(e) {
	e.None = "None", e.Desktop = "Desktop", e.Overlay = "Overlay", e.Popup = "Popup";
})(y ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetSelectSource.js
var st;
(function(e) {
	e.Plugins = "Plugins", e.Wallpapers = "Wallpapers";
})(st ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetSelectSubtype.js
var ct;
(function(e) {
	e.List = "List", e.Inline = "Inline";
})(ct ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WidgetStatus.js
var lt;
(function(e) {
	e.Pending = "Pending", e.Creating = "Creating", e.Mounting = "Mounting", e.Ready = "Ready", e.CrashedOnCreation = "CrashedOnCreation", e.Restarting = "Restarting";
})(lt ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WindowAttention.js
var ut;
(function(e) {
	e.None = "None", e.Flashing = "Flashing", e.Highlighted = "Highlighted";
})(ut ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WmDragBehavior.js
var dt;
(function(e) {
	e.Sort = "Sort", e.Swap = "Swap";
})(dt ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/WmStackBarVisibility.js
var ft;
(function(e) {
	e.Always = "Always", e.AsNeeded = "AsNeeded";
})(ft ||= {});
// node_modules/@seelen-ui/lib/dist/esm/gen/types/ZOrder.js
var pt;
(function(e) {
	e.TopMost = "TopMost", e.NoTopMost = "NoTopMost", e.Top = "Top", e.Bottom = "Bottom";
})(pt ||= {});
// node_modules/@seelen-ui/lib/dist/esm/src/utils/async.js
function mt(e, t) {
	let n = null, r = null, i = (...i) => {
		r = i, n && clearTimeout(n), n = setTimeout(() => {
			r &&= (e(...r), null), n = null;
		}, t);
	};
	return i.cancel = () => {
		n &&= (clearTimeout(n), null), r = null;
	}, i.flush = () => {
		n &&= (clearTimeout(n), null), r &&= (e(...r), null);
	}, i.pending = () => n !== null, i;
}
var ht = class {
	_rawValue;
	constructor(e) {
		this._rawValue = e;
	}
	lock = null;
	async acquire() {
		for (; this.lock;) await this.lock.__promise;
		let e, t, n = new Promise((n, r) => {
			e = n, t = r;
		});
		return this.lock = {
			__promise: n,
			__resolve: e,
			__reject: t
		}, new gt(this._rawValue, () => {
			this.lock = null, e();
		});
	}
	async runExclusive(e) {
		let t = await this.acquire();
		try {
			return await e(t.value);
		} finally {
			t.release();
		}
	}
}, gt = class {
	value;
	release;
	constructor(e, t) {
		this.value = e, this.release = t;
	}
}, _t = { value: [] };
async function vt() {
	_t.value = await g(p.SystemGetMonitors), _(m.SystemMonitorsChanged, ({ payload: e }) => {
		_t.value = e;
	});
}
function yt(e, t) {
	return _t.value.find((n) => n.rect.left <= e && e < n.rect.right && n.rect.top <= t && t < n.rect.bottom);
}
function bt() {
	return _t.value.find((e) => e.isPrimary);
}
function xt({ frame: { x: e, y: t, width: n, height: r }, originX: i, originY: a }) {
	i === v.Center ? e -= n / 2 : i === v.End && (e -= n), a === v.Center ? t -= r / 2 : a === v.End && (t -= r);
	let o = St({
		x: e,
		y: t,
		width: n,
		height: r
	});
	return {
		x: Math.round(o.x),
		y: Math.round(o.y),
		width: Math.round(o.width),
		height: Math.round(o.height)
	};
}
function St({ x: e, y: t, width: n, height: r }) {
	let i = yt(Math.round(e), Math.round(t)) || bt();
	if (i) {
		n = Math.min(n, i.rect.right - i.rect.left), r = Math.min(r, i.rect.bottom - i.rect.top);
		let a = e + n, o = t + r;
		e < i.rect.left && (e = i.rect.left), t < i.rect.top && (t = i.rect.top), a > i.rect.right && (e = i.rect.right - n), o > i.rect.bottom && (t = i.rect.bottom - r);
	}
	return {
		x: e,
		y: t,
		width: n,
		height: r
	};
}
// node_modules/@seelen-ui/lib/dist/esm/src/utils/DOM.js
var Ct = class {
	#e;
	#t = [];
	#n = [];
	constructor(e) {
		let t = document.getElementById(e);
		t || (t = document.createElement("style"), t.id = e, document.head.appendChild(t)), this.#e = t;
	}
	addVariable(e, t) {
		this.#t.push([e, t]);
	}
	addStyle(e) {
		this.#n.push(e);
	}
	clear() {
		this.#t = [], this.#n = [];
	}
	applyToDocument() {
		let e = this.#t.map(([e, t]) => `${e}: ${t};`).join("\n");
		this.#e.textContent = `:root {\n${e}\n}\n\n`, this.#e.textContent += this.#n.join("\n\n/* -=-=-=-=-=-=-=-=- */\n\n");
	}
}, wt = class {
	inner;
	constructor(e) {
		this.inner = e;
	}
	static getAsync() {
		return oe(this, p.SystemGetColors);
	}
	static onChange(e) {
		return se(e, this, m.ColorsChanged);
	}
	setAsCssVariables() {
		let e = new Ct("@deprecated/system-colors"), t = new Ct("@runtime/system-colors");
		for (let [n, r] of Object.entries(this.inner)) {
			let i = new Tt(r), { r: a, g: o, b: s } = r, c = n.replace("_", "-");
			e.addVariable(`--config-${c}-color`, i.toHexString()), e.addVariable(`--config-${c}-color-rgb`, `${a}, ${o}, ${s}`), c.startsWith("accent") && t.addVariable(`--system-${c}-color`, i.toHexString());
		}
		e.applyToDocument(), t.applyToDocument();
	}
}, Tt = class e {
	constructor(e) {
		this.r = e.r, this.g = e.g, this.b = e.b, this.a = e.a;
	}
	static random() {
		return new e({
			r: Math.floor(Math.random() * 255),
			g: Math.floor(Math.random() * 255),
			b: Math.floor(Math.random() * 255),
			a: 255
		});
	}
	static fromHex(t) {
		t.startsWith("#") && (t = t.slice(1)), t.length === 3 && (t = t.split("").map((e) => `${e}${e}`).join("")), t.length === 6 && (t = t.padStart(8, "f"));
		let n = parseInt(t.replace("#", ""), 16);
		return new e({
			r: n >> 24 & 255,
			g: n >> 16 & 255,
			b: n >> 8 & 255,
			a: n & 255
		});
	}
	toHexString() {
		return "#" + this.r.toString(16).padStart(2, "0") + this.g.toString(16).padStart(2, "0") + this.b.toString(16).padStart(2, "0") + (this.a === 255 ? "" : this.a.toString(16).padStart(2, "0"));
	}
	getRuntimeStyleSheet() {
		let e = "slu-lib-runtime-color-variables", t = document.getElementById(e);
		return t || (t = document.createElement("style"), t.id = e, t.textContent = ":root {\n}", document.head.appendChild(t)), t;
	}
	insertIntoStyleSheet(e) {
		let t = this.getRuntimeStyleSheet(), n = t.textContent.split("\n");
		n.pop();
		for (let [t, r] of Object.entries(e)) {
			let e = n.findIndex((e) => e.startsWith(t));
			e === -1 ? n.push(`${t}: ${r};`) : n[e] = `${t}: ${r};`;
		}
		n.push("}"), t.textContent = n.join("\n");
	}
	setAsCssVariable(e) {
		let t = e.replace("_", "-").replace(/[^a-zA-Z0-9\-]/g, "").toLowerCase();
		this.insertIntoStyleSheet({ [`--color-${t}`]: this.toHexString() });
	}
	calcLuminance(e) {
		if (e) {
			let e = this.r ** 2.2, t = this.g ** 2.2, n = this.b ** 2.2;
			return (.299 * e + .587 * t + .114 * n) ** (1 / 2.2);
		}
		return .2126 * this.r + .7152 * this.g + .0722 * this.b;
	}
	complementary() {
		return new e({
			r: 255 - this.r,
			g: 255 - this.g,
			b: 255 - this.b,
			a: this.a
		});
	}
}, Et = class {
	inner;
	constructor(e) {
		this.inner = e, Object.assign(this, this.inner);
	}
	static default() {
		return oe(this, p.StateGetDefaultSettings);
	}
	static getAsync() {
		return oe(this, p.StateGetSettings);
	}
	static onChange(e) {
		return se(e, this, m.StateSettingsChanged);
	}
	static loadCustom(e) {
		return oe(this, p.StateGetSettings, { path: e });
	}
	getCurrentWidgetConfig() {
		let e = bn.getCurrent(), t = e.id, { monitorId: n, instanceId: r } = e.decoded, i = this.inner.byWidget[t], a = r ? i?.$instances?.[r] : void 0, o = n ? this.inner.monitorsV3[n]?.byWidget[t] : void 0;
		return {
			...e.getDefaultConfig(),
			...i || {},
			...a || {},
			...o || {}
		};
	}
	save() {
		return g(p.StateWriteSettings, { settings: this.inner });
	}
};
// node_modules/@seelen-ui/lib/dist/esm/src/state/widget/performance.js
async function Dt() {
	Ot(await g(p.StateGetPerformanceMode)), _(m.StatePerformanceModeChanged, (e) => {
		Ot(e.payload);
	});
}
function Ot(e) {
	document.documentElement.dataset.performanceMode = e;
}
var kt = (e) => `${e}, ${e} *, ${e} *::before, ${e} *::after`, At = "\n  animation-duration: 0.001ms !important;\n  animation-iteration-count: 1 !important;\n  animation-delay: 0s !important;\n\n  transition-duration: 0.001ms !important;\n  transition-delay: 0s !important;\n\n  scroll-behavior: auto !important;\n", jt = `
${kt("html:not([data-widget-ready])")} {
  ${At}
}

${kt("html[data-performance-mode=\"Extreme\"]")} {
  ${At}
}

@media (prefers-reduced-motion: reduce) {
  ${At}
}
`;
function Mt() {
	let e = new Ct("@static/performance");
	e.addStyle(jt), e.applyToDocument();
}
// node_modules/@seelen-ui/lib/dist/esm/src/state/theme/theming.js
async function Nt() {
	let e = await Et.getAsync(), t = await Tn.getAsync();
	await Tn.onChange((n) => {
		t = n, t.applyToDocument(e.activeThemes, e.byTheme);
	}), await Et.onChange((n) => {
		e = n, t.applyToDocument(e.activeThemes, e.byTheme);
	}), Mt(), Pt(), (await wt.getAsync()).setAsCssVariables(), await wt.onChange((e) => e.setAsCssVariables()), t.applyToDocument(e.activeThemes, e.byTheme);
}
function Pt() {
	Ft(), setInterval(Ft, 6e4);
}
function Ft() {
	let e = /* @__PURE__ */ new Date(), t = navigator.language, n = e.getHours(), r = e.getMinutes(), i = new Intl.DateTimeFormat(t, { weekday: "long" }).format(e), a = new Intl.DateTimeFormat(t, { month: "long" }).format(e), o = e.getDate(), s = e.getMonth() + 1, c = e.getFullYear(), l = new Ct("@runtime/date-variables");
	l.addVariable("--date-hour", String(n)), l.addVariable("--date-minute", String(r)), l.addVariable("--date-day-name", i), l.addVariable("--date-month-name", a), l.addVariable("--date-day", String(o)), l.addVariable("--date-month", String(s)), l.addVariable("--date-year", String(c)), l.applyToDocument();
}
// node_modules/@tauri-apps/api/dpi.js
function b(e) {
	return e < 0 ? -Math.round(-e) : Math.round(e);
}
var It = class e {
	constructor(...e) {
		this.type = "Logical", e.length === 1 ? "Logical" in e[0] ? (this.width = e[0].Logical.width, this.height = e[0].Logical.height) : (this.width = e[0].width, this.height = e[0].height) : (this.width = e[0], this.height = e[1]);
	}
	toPhysical(e) {
		return new Lt(this.width * e, this.height * e);
	}
	round() {
		return new e(b(this.width), b(this.height));
	}
	[r]() {
		return {
			width: this.width,
			height: this.height
		};
	}
	toJSON() {
		return this[r]();
	}
}, Lt = class e {
	constructor(...e) {
		this.type = "Physical", e.length === 1 ? "Physical" in e[0] ? (this.width = e[0].Physical.width, this.height = e[0].Physical.height) : (this.width = e[0].width, this.height = e[0].height) : (this.width = e[0], this.height = e[1]);
	}
	toLogical(e) {
		return new It(this.width / e, this.height / e);
	}
	round() {
		return new e(b(this.width), b(this.height));
	}
	[r]() {
		return {
			width: this.width,
			height: this.height
		};
	}
	toJSON() {
		return this[r]();
	}
}, x = class {
	constructor(e) {
		this.size = e;
	}
	toLogical(e) {
		return this.size instanceof It ? this.size : this.size.toLogical(e);
	}
	toPhysical(e) {
		return this.size instanceof Lt ? this.size : this.size.toPhysical(e);
	}
	[r]() {
		return { [`${this.size.type}`]: {
			width: this.size.width,
			height: this.size.height
		} };
	}
	toJSON() {
		return this[r]();
	}
}, Rt = class e {
	constructor(...e) {
		this.type = "Logical", e.length === 1 ? "Logical" in e[0] ? (this.x = e[0].Logical.x, this.y = e[0].Logical.y) : (this.x = e[0].x, this.y = e[0].y) : (this.x = e[0], this.y = e[1]);
	}
	toPhysical(e) {
		return new S(this.x * e, this.y * e);
	}
	round() {
		return new e(b(this.x), b(this.y));
	}
	[r]() {
		return {
			x: this.x,
			y: this.y
		};
	}
	toJSON() {
		return this[r]();
	}
}, S = class e {
	constructor(...e) {
		this.type = "Physical", e.length === 1 ? "Physical" in e[0] ? (this.x = e[0].Physical.x, this.y = e[0].Physical.y) : (this.x = e[0].x, this.y = e[0].y) : (this.x = e[0], this.y = e[1]);
	}
	toLogical(e) {
		return new Rt(this.x / e, this.y / e);
	}
	round() {
		return new e(b(this.x), b(this.y));
	}
	[r]() {
		return {
			x: this.x,
			y: this.y
		};
	}
	toJSON() {
		return this[r]();
	}
}, zt = class {
	constructor(e) {
		this.position = e;
	}
	toLogical(e) {
		return this.position instanceof Rt ? this.position : this.position.toLogical(e);
	}
	toPhysical(e) {
		return this.position instanceof S ? this.position : this.position.toPhysical(e);
	}
	[r]() {
		return { [`${this.position.type}`]: {
			x: this.position.x,
			y: this.position.y
		} };
	}
	toJSON() {
		return this[r]();
	}
}, Bt = class e extends o {
	constructor(e) {
		super(e);
	}
	static async new(t, n, r) {
		return a("plugin:image|new", {
			rgba: t,
			width: n,
			height: r
		}).then((t) => new e(t));
	}
	static async fromBytes(t) {
		return a("plugin:image|from_bytes", { bytes: t }).then((t) => new e(t));
	}
	static async fromPath(t) {
		return a("plugin:image|from_path", { path: t }).then((t) => new e(t));
	}
	async rgba() {
		return a("plugin:image|rgba", { rid: this.rid }).then((e) => new Uint8Array(e));
	}
	async size() {
		return a("plugin:image|size", { rid: this.rid });
	}
};
function Vt(e) {
	return e == null ? null : typeof e == "string" ? e : e instanceof Bt ? e.rid : e;
}
// node_modules/@tauri-apps/api/window.js
var Ht;
(function(e) {
	e[e.Critical = 1] = "Critical", e[e.Informational = 2] = "Informational";
})(Ht ||= {});
var Ut = class {
	constructor(e) {
		this._preventDefault = !1, this.event = e.event, this.id = e.id;
	}
	preventDefault() {
		this._preventDefault = !0;
	}
	isPreventDefault() {
		return this._preventDefault;
	}
}, Wt;
(function(e) {
	e.None = "none", e.Normal = "normal", e.Indeterminate = "indeterminate", e.Paused = "paused", e.Error = "error";
})(Wt ||= {});
function C() {
	return new qt(window.__TAURI_INTERNALS__.metadata.currentWindow.label, { skip: !0 });
}
async function Gt() {
	return a("plugin:window|get_all_windows").then((e) => e.map((e) => new qt(e, { skip: !0 })));
}
var Kt = ["tauri://created", "tauri://error"], qt = class {
	constructor(e, t = {}) {
		this.label = e, this.listeners = Object.create(null), t?.skip || a("plugin:window|create", { options: {
			...t,
			parent: typeof t.parent == "string" ? t.parent : t.parent?.label,
			label: e
		} }).then(async () => this.emit("tauri://created")).catch(async (e) => this.emit("tauri://error", e));
	}
	static async getByLabel(e) {
		return (await Gt()).find((t) => t.label === e) ?? null;
	}
	static getCurrent() {
		return C();
	}
	static async getAll() {
		return Gt();
	}
	static async getFocusedWindow() {
		for (let e of await Gt()) if (await e.isFocused()) return e;
		return null;
	}
	async listen(e, t) {
		return this._handleTauriEvent(e, t) ? () => {
			let n = this.listeners[e];
			n.splice(n.indexOf(t), 1);
		} : l(e, t, { target: {
			kind: "Window",
			label: this.label
		} });
	}
	async once(e, t) {
		return this._handleTauriEvent(e, t) ? () => {
			let n = this.listeners[e];
			n.splice(n.indexOf(t), 1);
		} : u(e, t, { target: {
			kind: "Window",
			label: this.label
		} });
	}
	async emit(e, t) {
		if (Kt.includes(e)) for (let n of this.listeners[e] || []) n({
			event: e,
			id: -1,
			payload: t
		});
		else return d(e, t);
	}
	async emitTo(e, t, n) {
		if (Kt.includes(t)) for (let e of this.listeners[t] || []) e({
			event: t,
			id: -1,
			payload: n
		});
		else return f(e, t, n);
	}
	_handleTauriEvent(e, t) {
		return Kt.includes(e) ? (e in this.listeners ? this.listeners[e].push(t) : this.listeners[e] = [t], !0) : !1;
	}
	async scaleFactor() {
		return a("plugin:window|scale_factor", { label: this.label });
	}
	async innerPosition() {
		return a("plugin:window|inner_position", { label: this.label }).then((e) => new S(e));
	}
	async outerPosition() {
		return a("plugin:window|outer_position", { label: this.label }).then((e) => new S(e));
	}
	async innerSize() {
		return a("plugin:window|inner_size", { label: this.label }).then((e) => new Lt(e));
	}
	async outerSize() {
		return a("plugin:window|outer_size", { label: this.label }).then((e) => new Lt(e));
	}
	async isFullscreen() {
		return a("plugin:window|is_fullscreen", { label: this.label });
	}
	async isMinimized() {
		return a("plugin:window|is_minimized", { label: this.label });
	}
	async isMaximized() {
		return a("plugin:window|is_maximized", { label: this.label });
	}
	async isFocused() {
		return a("plugin:window|is_focused", { label: this.label });
	}
	async isDecorated() {
		return a("plugin:window|is_decorated", { label: this.label });
	}
	async isResizable() {
		return a("plugin:window|is_resizable", { label: this.label });
	}
	async isMaximizable() {
		return a("plugin:window|is_maximizable", { label: this.label });
	}
	async isMinimizable() {
		return a("plugin:window|is_minimizable", { label: this.label });
	}
	async isClosable() {
		return a("plugin:window|is_closable", { label: this.label });
	}
	async isVisible() {
		return a("plugin:window|is_visible", { label: this.label });
	}
	async title() {
		return a("plugin:window|title", { label: this.label });
	}
	async theme() {
		return a("plugin:window|theme", { label: this.label });
	}
	async isAlwaysOnTop() {
		return a("plugin:window|is_always_on_top", { label: this.label });
	}
	async activityName() {
		return a("plugin:window|activity_name", { label: this.label });
	}
	async sceneIdentifier() {
		return a("plugin:window|scene_identifier", { label: this.label });
	}
	async center() {
		return a("plugin:window|center", { label: this.label });
	}
	async requestUserAttention(e) {
		let t = null;
		return e && (t = e === Ht.Critical ? { type: "Critical" } : { type: "Informational" }), a("plugin:window|request_user_attention", {
			label: this.label,
			value: t
		});
	}
	async setResizable(e) {
		return a("plugin:window|set_resizable", {
			label: this.label,
			value: e
		});
	}
	async setEnabled(e) {
		return a("plugin:window|set_enabled", {
			label: this.label,
			value: e
		});
	}
	async isEnabled() {
		return a("plugin:window|is_enabled", { label: this.label });
	}
	async setMaximizable(e) {
		return a("plugin:window|set_maximizable", {
			label: this.label,
			value: e
		});
	}
	async setMinimizable(e) {
		return a("plugin:window|set_minimizable", {
			label: this.label,
			value: e
		});
	}
	async setClosable(e) {
		return a("plugin:window|set_closable", {
			label: this.label,
			value: e
		});
	}
	async setTitle(e) {
		return a("plugin:window|set_title", {
			label: this.label,
			value: e
		});
	}
	async maximize() {
		return a("plugin:window|maximize", { label: this.label });
	}
	async unmaximize() {
		return a("plugin:window|unmaximize", { label: this.label });
	}
	async toggleMaximize() {
		return a("plugin:window|toggle_maximize", { label: this.label });
	}
	async minimize() {
		return a("plugin:window|minimize", { label: this.label });
	}
	async unminimize() {
		return a("plugin:window|unminimize", { label: this.label });
	}
	async show() {
		return a("plugin:window|show", { label: this.label });
	}
	async hide() {
		return a("plugin:window|hide", { label: this.label });
	}
	async close() {
		return a("plugin:window|close", { label: this.label });
	}
	async destroy() {
		return a("plugin:window|destroy", { label: this.label });
	}
	async setDecorations(e) {
		return a("plugin:window|set_decorations", {
			label: this.label,
			value: e
		});
	}
	async setShadow(e) {
		return a("plugin:window|set_shadow", {
			label: this.label,
			value: e
		});
	}
	async setEffects(e) {
		return a("plugin:window|set_effects", {
			label: this.label,
			value: e
		});
	}
	async clearEffects() {
		return a("plugin:window|set_effects", {
			label: this.label,
			value: null
		});
	}
	async setAlwaysOnTop(e) {
		return a("plugin:window|set_always_on_top", {
			label: this.label,
			value: e
		});
	}
	async setAlwaysOnBottom(e) {
		return a("plugin:window|set_always_on_bottom", {
			label: this.label,
			value: e
		});
	}
	async setContentProtected(e) {
		return a("plugin:window|set_content_protected", {
			label: this.label,
			value: e
		});
	}
	async setSize(e) {
		return a("plugin:window|set_size", {
			label: this.label,
			value: e instanceof x ? e : new x(e)
		});
	}
	async setMinSize(e) {
		return a("plugin:window|set_min_size", {
			label: this.label,
			value: e instanceof x ? e : e ? new x(e) : null
		});
	}
	async setMaxSize(e) {
		return a("plugin:window|set_max_size", {
			label: this.label,
			value: e instanceof x ? e : e ? new x(e) : null
		});
	}
	async setSizeConstraints(e) {
		function t(e) {
			return e ? { Logical: e } : null;
		}
		return a("plugin:window|set_size_constraints", {
			label: this.label,
			value: {
				minWidth: t(e?.minWidth),
				minHeight: t(e?.minHeight),
				maxWidth: t(e?.maxWidth),
				maxHeight: t(e?.maxHeight)
			}
		});
	}
	async setPosition(e) {
		return a("plugin:window|set_position", {
			label: this.label,
			value: e instanceof zt ? e : new zt(e)
		});
	}
	async setFullscreen(e) {
		return a("plugin:window|set_fullscreen", {
			label: this.label,
			value: e
		});
	}
	async setFullscreenOnMonitor(e) {
		return a("plugin:window|set_fullscreen_on_monitor", {
			label: this.label,
			value: e
		});
	}
	async setSimpleFullscreen(e) {
		return a("plugin:window|set_simple_fullscreen", {
			label: this.label,
			value: e
		});
	}
	async setFocus() {
		return a("plugin:window|set_focus", { label: this.label });
	}
	async setFocusable(e) {
		return a("plugin:window|set_focusable", {
			label: this.label,
			value: e
		});
	}
	async setIcon(e) {
		return a("plugin:window|set_icon", {
			label: this.label,
			value: Vt(e)
		});
	}
	async setSkipTaskbar(e) {
		return a("plugin:window|set_skip_taskbar", {
			label: this.label,
			value: e
		});
	}
	async setCursorGrab(e) {
		return a("plugin:window|set_cursor_grab", {
			label: this.label,
			value: e
		});
	}
	async setCursorVisible(e) {
		return a("plugin:window|set_cursor_visible", {
			label: this.label,
			value: e
		});
	}
	async setCursorIcon(e) {
		return a("plugin:window|set_cursor_icon", {
			label: this.label,
			value: e
		});
	}
	async setBackgroundColor(e) {
		return a("plugin:window|set_background_color", {
			label: this.label,
			value: e
		});
	}
	async setCursorPosition(e) {
		return a("plugin:window|set_cursor_position", {
			label: this.label,
			value: e instanceof zt ? e : new zt(e)
		});
	}
	async setIgnoreCursorEvents(e) {
		return a("plugin:window|set_ignore_cursor_events", {
			label: this.label,
			value: e
		});
	}
	async startDragging() {
		return a("plugin:window|start_dragging", { label: this.label });
	}
	async startResizeDragging(e) {
		return a("plugin:window|start_resize_dragging", {
			label: this.label,
			value: e
		});
	}
	async setBadgeCount(e) {
		return a("plugin:window|set_badge_count", {
			label: this.label,
			value: e
		});
	}
	async setBadgeLabel(e) {
		return a("plugin:window|set_badge_label", {
			label: this.label,
			value: e
		});
	}
	async setOverlayIcon(e) {
		return a("plugin:window|set_overlay_icon", {
			label: this.label,
			value: e ? Vt(e) : void 0
		});
	}
	async setProgressBar(e) {
		return a("plugin:window|set_progress_bar", {
			label: this.label,
			value: e
		});
	}
	async setVisibleOnAllWorkspaces(e) {
		return a("plugin:window|set_visible_on_all_workspaces", {
			label: this.label,
			value: e
		});
	}
	async setTitleBarStyle(e) {
		return a("plugin:window|set_title_bar_style", {
			label: this.label,
			value: e
		});
	}
	async setTheme(e) {
		return a("plugin:window|set_theme", {
			label: this.label,
			value: e
		});
	}
	async onResized(e) {
		return this.listen(s.WINDOW_RESIZED, (t) => {
			t.payload = new Lt(t.payload), e(t);
		});
	}
	async onMoved(e) {
		return this.listen(s.WINDOW_MOVED, (t) => {
			t.payload = new S(t.payload), e(t);
		});
	}
	async onCloseRequested(e) {
		return this.listen(s.WINDOW_CLOSE_REQUESTED, async (t) => {
			let n = new Ut(t);
			await e(n), n.isPreventDefault() || await this.destroy();
		});
	}
	async onDragDropEvent(e) {
		let t = await this.listen(s.DRAG_ENTER, (t) => {
			e({
				...t,
				payload: {
					type: "enter",
					paths: t.payload.paths,
					position: new S(t.payload.position)
				}
			});
		}), n = await this.listen(s.DRAG_OVER, (t) => {
			e({
				...t,
				payload: {
					type: "over",
					position: new S(t.payload.position)
				}
			});
		}), r = await this.listen(s.DRAG_DROP, (t) => {
			e({
				...t,
				payload: {
					type: "drop",
					paths: t.payload.paths,
					position: new S(t.payload.position)
				}
			});
		}), i = await this.listen(s.DRAG_LEAVE, (t) => {
			e({
				...t,
				payload: { type: "leave" }
			});
		});
		return async () => {
			await Promise.all([
				t(),
				r(),
				n(),
				i()
			]);
		};
	}
	async onFocusChanged(e) {
		let t = await this.listen(s.WINDOW_FOCUS, (t) => {
			e({
				...t,
				payload: !0
			});
		}), n = await this.listen(s.WINDOW_BLUR, (t) => {
			e({
				...t,
				payload: !1
			});
		});
		return async () => {
			await Promise.all([t(), n()]);
		};
	}
	async onScaleChanged(e) {
		return this.listen(s.WINDOW_SCALE_FACTOR_CHANGED, (t) => {
			t.payload.size = new Lt(t.payload.size), e(t);
		});
	}
	async onThemeChanged(e) {
		return this.listen(s.WINDOW_THEME_CHANGED, e);
	}
}, Jt;
(function(e) {
	e.Disabled = "disabled", e.Throttle = "throttle", e.Suspend = "suspend";
})(Jt ||= {});
var Yt;
(function(e) {
	e.Default = "default", e.FluentOverlay = "fluentOverlay";
})(Yt ||= {});
var Xt;
(function(e) {
	e.AppearanceBased = "appearanceBased", e.Light = "light", e.Dark = "dark", e.MediumLight = "mediumLight", e.UltraDark = "ultraDark", e.Titlebar = "titlebar", e.Selection = "selection", e.Menu = "menu", e.Popover = "popover", e.Sidebar = "sidebar", e.HeaderView = "headerView", e.Sheet = "sheet", e.WindowBackground = "windowBackground", e.HudWindow = "hudWindow", e.FullScreenUI = "fullScreenUI", e.Tooltip = "tooltip", e.ContentBackground = "contentBackground", e.UnderWindowBackground = "underWindowBackground", e.UnderPageBackground = "underPageBackground", e.LiquidGlassRegular = "liquidGlassRegular", e.LiquidGlassClear = "liquidGlassClear", e.Mica = "mica", e.Blur = "blur", e.Acrylic = "acrylic", e.Tabbed = "tabbed", e.TabbedDark = "tabbedDark", e.TabbedLight = "tabbedLight";
})(Xt ||= {});
var Zt;
(function(e) {
	e.FollowsWindowActiveState = "followsWindowActiveState", e.Active = "active", e.Inactive = "inactive";
})(Zt ||= {});
// node_modules/@tauri-apps/api/webview.js
function Qt() {
	return new tn(C(), window.__TAURI_INTERNALS__.metadata.currentWebview.label, { skip: !0 });
}
async function $t() {
	return a("plugin:webview|get_all_webviews").then((e) => e.map((e) => new tn(new qt(e.windowLabel, { skip: !0 }), e.label, { skip: !0 })));
}
var en = ["tauri://created", "tauri://error"], tn = class {
	constructor(e, t, n) {
		this.window = e, this.label = t, this.listeners = Object.create(null), n?.skip || a("plugin:webview|create_webview", {
			windowLabel: e.label,
			options: {
				...n,
				label: t,
				onNewWindow: typeof n?.onNewWindow == "string" ? { action: n.onNewWindow } : n?.onNewWindow
			}
		}).then(async () => this.emit("tauri://created")).catch(async (e) => this.emit("tauri://error", e));
	}
	static async getByLabel(e) {
		return (await $t()).find((t) => t.label === e) ?? null;
	}
	static getCurrent() {
		return Qt();
	}
	static async getAll() {
		return $t();
	}
	async listen(e, t) {
		return this._handleTauriEvent(e, t) ? () => {
			let n = this.listeners[e];
			n.splice(n.indexOf(t), 1);
		} : l(e, t, { target: {
			kind: "Webview",
			label: this.label
		} });
	}
	async once(e, t) {
		return this._handleTauriEvent(e, t) ? () => {
			let n = this.listeners[e];
			n.splice(n.indexOf(t), 1);
		} : u(e, t, { target: {
			kind: "Webview",
			label: this.label
		} });
	}
	async emit(e, t) {
		if (en.includes(e)) for (let n of this.listeners[e] || []) n({
			event: e,
			id: -1,
			payload: t
		});
		else return d(e, t);
	}
	async emitTo(e, t, n) {
		if (en.includes(t)) for (let e of this.listeners[t] || []) e({
			event: t,
			id: -1,
			payload: n
		});
		else return f(e, t, n);
	}
	_handleTauriEvent(e, t) {
		return en.includes(e) ? (e in this.listeners ? this.listeners[e].push(t) : this.listeners[e] = [t], !0) : !1;
	}
	async position() {
		return a("plugin:webview|webview_position", { label: this.label }).then((e) => new S(e));
	}
	async size() {
		return a("plugin:webview|webview_size", { label: this.label }).then((e) => new Lt(e));
	}
	async close() {
		return a("plugin:webview|webview_close", { label: this.label });
	}
	async setSize(e) {
		return a("plugin:webview|set_webview_size", {
			label: this.label,
			value: e instanceof x ? e : new x(e)
		});
	}
	async setPosition(e) {
		return a("plugin:webview|set_webview_position", {
			label: this.label,
			value: e instanceof zt ? e : new zt(e)
		});
	}
	async setFocus() {
		return a("plugin:webview|set_webview_focus", { label: this.label });
	}
	async setAutoResize(e) {
		return a("plugin:webview|set_webview_auto_resize", {
			label: this.label,
			value: e
		});
	}
	async hide() {
		return a("plugin:webview|webview_hide", { label: this.label });
	}
	async show() {
		return a("plugin:webview|webview_show", { label: this.label });
	}
	async setZoom(e) {
		return a("plugin:webview|set_webview_zoom", {
			label: this.label,
			value: e
		});
	}
	async reparent(e) {
		return a("plugin:webview|reparent", {
			label: this.label,
			window: typeof e == "string" ? e : e.label
		});
	}
	async clearAllBrowsingData() {
		return a("plugin:webview|clear_all_browsing_data");
	}
	async setBackgroundColor(e) {
		return a("plugin:webview|set_webview_background_color", {
			label: this.label,
			value: e
		});
	}
	async onDragDropEvent(e) {
		let t = await this.listen(s.DRAG_ENTER, (t) => {
			e({
				...t,
				payload: {
					type: "enter",
					paths: t.payload.paths,
					position: new S(t.payload.position)
				}
			});
		}), n = await this.listen(s.DRAG_OVER, (t) => {
			e({
				...t,
				payload: {
					type: "over",
					position: new S(t.payload.position)
				}
			});
		}), r = await this.listen(s.DRAG_DROP, (t) => {
			e({
				...t,
				payload: {
					type: "drop",
					paths: t.payload.paths,
					position: new S(t.payload.position)
				}
			});
		}), i = await this.listen(s.DRAG_LEAVE, (t) => {
			e({
				...t,
				payload: { type: "leave" }
			});
		});
		return async () => {
			await Promise.all([
				t(),
				r(),
				n(),
				i()
			]);
		};
	}
}, nn = class {
	_windowId = "";
	webview = Qt();
	window = C();
	get windowId() {
		return this._windowId;
	}
	async prepare() {
		this._windowId = await g(p.GetSelfWindowId);
	}
}, rn;
function an(e) {
	return rn || (rn = /* @__PURE__ */ new Set(), C().onResized(({ payload: e }) => {
		rn.forEach((t) => t(e));
	})), rn.add(e), () => {
		rn.delete(e);
	};
}
var on;
function sn(e) {
	return on || (on = /* @__PURE__ */ new Set(), C().onMoved(({ payload: e }) => {
		on.forEach((t) => t(e));
	})), on.add(e), () => {
		on.delete(e);
	};
}
var cn = class extends nn {
	_size = {
		width: 0,
		height: 0
	};
	_position = {
		x: 0,
		y: 0
	};
	async prepare() {
		await super.prepare();
		let e = C();
		an((e) => this._size = e), sn((e) => this._position = e), this._size = await e.outerSize(), this._position = await e.outerPosition();
	}
	get size() {
		return { ...this._size };
	}
	get position() {
		return { ...this._position };
	}
	get frame() {
		return {
			...this._position,
			...this._size
		};
	}
	get rect() {
		return {
			left: this._position.x,
			top: this._position.y,
			right: this._position.x + this._size.width,
			bottom: this._position.y + this._size.height
		};
	}
	onResized(e) {
		return an(e);
	}
	onMoved(e) {
		return sn(e);
	}
	onFrameChange(e) {
		let t = an((t) => e({
			...t,
			...this._position
		})), n = sn((t) => e({
			...t,
			...this._size
		}));
		return () => {
			t(), n();
		};
	}
	onRectChange(e) {
		return this.onFrameChange((t) => e({
			left: t.x,
			top: t.y,
			right: t.x + t.width,
			bottom: t.y + t.height
		}));
	}
	async __unsafe_setSelfPosition(e, t) {
		await g(p.SetSelfPosition, { rect: {
			left: Math.round(e.left),
			top: Math.round(e.top),
			right: Math.round(e.right),
			bottom: Math.round(e.bottom)
		} }), t.x = e.left, t.y = e.top, t.width = e.right - e.left, t.height = e.bottom - e.top;
	}
}, ln;
function un(e) {
	return ln || (ln = /* @__PURE__ */ new Set(), Qt().listen(m.WidgetTriggered, ({ payload: e }) => {
		ln.forEach((t) => t(e));
	})), ln.add(e), () => {
		ln.delete(e);
	};
}
var dn = class extends cn {
	onTrigger(e) {
		return un(e);
	}
}, w = new ht(new class {
	x = 0;
	y = 0;
	width = 0;
	height = 0;
	init(e) {
		let { x: t, y: n, width: r, height: i } = e.frame;
		this.width = r, this.height = i, this.x = t, this.y = n, e.onResized((e) => {
			w.runExclusive((t) => {
				t.width = e.width, t.height = e.height;
			});
		}), e.onMoved((e) => {
			w.runExclusive((t) => {
				t.x = e.x, t.y = e.y;
			});
		});
	}
}()), fn = class extends dn {
	autoSize = {
		enabled: !1,
		element: document.body,
		fitOnScreen: !0
	};
	constructor() {
		super(), this.executeAutoSize = this.executeAutoSize.bind(this);
	}
	setupAutoSizer(e, t) {
		this.autoSize = {
			...this.autoSize,
			element: e,
			fitOnScreen: t,
			enabled: !0
		}, this.window.setResizable(!1), this.onTrigger(({ alignX: e, alignY: t }) => {
			w.runExclusive(() => {
				this.autoSize.originX = e, this.autoSize.originY = t;
			});
		}), new ResizeObserver(this.executeAutoSize).observe(e, { box: "border-box" });
	}
	async executeAutoSize() {
		let e = await w.acquire(), { x: t, y: n, width: r, height: i } = e.value, a = {
			x: t,
			y: n,
			width: Math.ceil(this.autoSize.element.scrollWidth * globalThis.window.devicePixelRatio),
			height: Math.ceil(this.autoSize.element.scrollHeight * globalThis.window.devicePixelRatio)
		}, o = a.width - r, s = a.height - i;
		if (o === 0 && s === 0) e.release();
		else {
			this.autoSize.originX === v.Center ? a.x -= o / 2 : this.autoSize.originX === v.End && (a.x -= o), this.autoSize.originY === v.Center ? a.y -= s / 2 : this.autoSize.originY === v.End && (a.y -= s), this.autoSize.fitOnScreen && (a = St(a));
			try {
				await this.__unsafe_setSelfPosition({
					left: a.x,
					top: a.y,
					right: a.x + a.width,
					bottom: a.y + a.height
				}, e.value);
			} finally {
				e.release();
			}
		}
	}
}, pn = 200, mn = mt(async () => {
	let e = C();
	await e.isVisible() || await e.close();
}, 3e4), hn = class extends fn {
	_destroyOnHide = !1;
	_visibilityToken = 0;
	_visible = !1;
	get visible() {
		return this._visible;
	}
	_visibilitySubs = /* @__PURE__ */ new Set();
	onVisibilityChange(e) {
		return this._visibilitySubs.add(e), () => {
			this._visibilitySubs.delete(e);
		};
	}
	setVisible(e) {
		this._visible !== e && (this._visible = e, this._visibilitySubs.forEach((t) => t(e)));
	}
	async show() {
		let e = ++this._visibilityToken;
		this.setVisible(!0), mn.cancel(), await this.window.show(), e === this._visibilityToken && delete globalThis.document.documentElement.dataset.widgetHidden;
	}
	async hide() {
		let e = ++this._visibilityToken;
		globalThis.document.documentElement.dataset.widgetHidden = "", this.setVisible(!1), await this.waitHideAnimations(), e === this._visibilityToken && (await this.window.hide(), this._destroyOnHide && e === this._visibilityToken && mn());
	}
	async waitHideAnimations() {
		let e = globalThis.document.getAnimations().filter((e) => e.effect?.getComputedTiming().iterations !== 1e400);
		if (e.length === 0) return;
		let t;
		await Promise.race([Promise.allSettled(e.map((e) => e.finished)), new Promise((e) => t = setTimeout(e, pn))]), clearTimeout(t);
	}
}, gn = class extends hn {}, _n = 150, vn = class {
	popupRect;
	hide;
	anchor = null;
	unlisten = null;
	hideDelayed;
	constructor(e, t) {
		this.popupRect = e, this.hide = t, this.hideDelayed = mt(() => {
			this.stop(), this.hide().catch(console.error);
		}, _n);
	}
	start(e) {
		this.anchor = e, this.hideDelayed.cancel(), this.unlisten ||= _(m.GlobalMouseMove, ({ payload: [e, t] }) => {
			yn(e, t, this.popupRect(), this.anchor) ? this.hideDelayed.cancel() : this.hideDelayed();
		});
	}
	stop() {
		this.hideDelayed.cancel();
		let e = this.unlisten;
		this.unlisten = null, e?.then((e) => e()).catch(console.error);
	}
};
function yn(e, t, n, r) {
	let i = r ? Math.min(n.left, r.left) : n.left, a = r ? Math.min(n.top, r.top) : n.top, o = r ? Math.max(n.right, r.right) : n.right, s = r ? Math.max(n.bottom, r.bottom) : n.bottom;
	return e >= i && e <= o && t >= a && t <= s;
}
// node_modules/@seelen-ui/lib/dist/esm/src/state/widget/mod.js
var bn = class e extends gn {
	static getCurrent() {
		let t = globalThis;
		if (!t.__SLU_WIDGET) throw Error("The library is being used on a non Seelen UI environment");
		return t.__SLU_WIDGET_INSTANCE ||= new e(t.__SLU_WIDGET);
	}
	static get self() {
		return e.getCurrent();
	}
	id;
	def;
	decoded;
	runtimeState = {
		initialized: !1,
		ready: !1
	};
	constructor(e) {
		super(), this.def = e;
		let [t, n] = Sn(), r = new URLSearchParams(n), i = Object.freeze(Object.fromEntries(r));
		this.id = t, this.decoded = Object.freeze({
			label: `${t}${n ? `?${n}` : ""}`,
			monitorId: i.monitorId || null,
			instanceId: i.instanceId || null,
			params: Object.freeze(Object.fromEntries(r))
		});
	}
	get isReady() {
		return this.runtimeState.ready;
	}
	getDefaultConfig() {
		let e = { enabled: !0 };
		for (let t of this.def.settings) Object.assign(e, Cn(t));
		return e;
	}
	applyDesktopPreset() {}
	applyOverlayPreset() {}
	applyPopupPreset(e) {
		let t = new vn(() => this.rect, () => this.hide()), n = !0;
		this.onVisibilityChange((e) => {
			e || t.stop();
		}), this.onTrigger(async ({ desiredPosition: r, alignX: i, alignY: a, source: o, anchorRect: s }) => {
			let c = o === Je.Hover;
			e && !c && this.visible ? await this.hide() : (r && await this.adjustAndSetPosition(r.x, r.y, i, a), n === c && (n = !c, await this.window.setFocusable(n)), await this.show(), c ? t.start(s ?? null) : (t.stop(), await this.focus()), this.autoSize.enabled && await this.executeAutoSize());
		});
	}
	hideOnFocusLoss() {
		let e = !1, t = mt(() => {
			this.hide();
		}, 100);
		_(m.GlobalFocusChanged, ({ payload: n }) => {
			n.id !== this.windowId && n.ownerId !== this.windowId ? (e && t(), e = !1) : (e = !0, t.cancel());
		});
	}
	async persistPositionAndSize() {
		let e = globalThis.window.localStorage, [t, n, r, i] = [
			"x",
			"y",
			"width",
			"height"
		].map((t) => e.getItem(`${t}`));
		if (t && n) {
			let e = St(await w.runExclusive((e) => ({
				x: Number(t),
				y: Number(n),
				width: this.autoSize.enabled ? e.width : Number(r),
				height: this.autoSize.enabled ? e.height : Number(i)
			})));
			await this.setPosition({
				left: e.x,
				top: e.y,
				right: e.x + e.width,
				bottom: e.y + e.height
			});
		}
		this.onMoved(mt((t) => {
			let { x: n, y: r } = t.payload;
			e.setItem("x", n.toString()), e.setItem("y", r.toString()), console.info(`Widget position saved: ${n} ${r}`);
		}, 500)), this.autoSize.enabled || this.onResized(mt((t) => {
			let { width: n, height: r } = t.payload;
			e.setItem("width", n.toString()), e.setItem("height", r.toString()), console.info(`Widget size saved: ${n} ${r}`);
		}, 500));
	}
	async normalizeDevicePixelRatio() {
		await g(p.NormalizeSelfDevicePixelRatio);
	}
	async init(e = {}) {
		if (this.runtimeState.initialized) console.warn("Widget already initialized");
		else {
			switch (this.runtimeState.initialized = !0, await this.prepare(), this._destroyOnHide = e.closeOnHide ?? this.def.lazy, e.normalizeDevicePixelRatio && await this.normalizeDevicePixelRatio(), await vt(), await w.runExclusive((e) => {
				e.init(this);
			}), e.autoSizeByContent && this.setupAutoSizer(e.autoSizeByContent, e.autoSizeFitOnScreen ?? !0), (e.saveAndRestoreLastRect ?? this.def.preset === y.Desktop) && await this.persistPositionAndSize(), (e.hideOnFocusLoss ?? this.def.preset === y.Popup) && this.hideOnFocusLoss(), this.def.preset) {
				case y.None: break;
				case y.Desktop:
					this.applyDesktopPreset();
					break;
				case y.Overlay:
					this.applyOverlayPreset();
					break;
				case y.Popup: this.applyPopupPreset(e.toggleOnTrigger ?? !0);
			}
			(e.useThemes ?? !0) && await Nt(), e.disableCssAnimations ?? !0 ? await Dt() : console.trace("Animations won't be disabled because widget configuration");
		}
	}
	preReadyTasks = [];
	async ready(e = {}) {
		if (!this.runtimeState.initialized) throw Error("Widget was not initialized before ready");
		if (this.runtimeState.ready) {
			console.warn("Widget is already ready");
			return;
		}
		this.runtimeState.ready = !0;
		let { show: t = !this.def.lazy } = e, n = await this.window.isVisible();
		this._visible = n, globalThis.document.documentElement.toggleAttribute("data-widget-hidden", !n), globalThis.getComputedStyle(globalThis.document.documentElement).opacity, this.autoSize.enabled && await this.executeAutoSize();
		for (let e of this.preReadyTasks) await e;
		globalThis.document.documentElement.dataset.widgetReady = "", await g(p.SetCurrentWidgetStatus, { status: lt.Ready }), t && !n && await this.show();
	}
	_attach = { enabled: !1 };
	attachPosition() {
		this._attach.enabled || this.autoSize.enabled || (this._attach.enabled = !0, this._attach.unsub = this.onRectChange((e) => {
			if (!this._attach.rect) return;
			let t = this._attach.rect;
			(t.left !== e.left || t.top !== e.top || t.right !== e.right || t.bottom !== e.bottom) && this.setPosition(t);
		}));
	}
	unattachPosition() {
		this._attach.enabled = !1, this._attach.unsub?.(), this._attach.unsub = void 0;
	}
	async adjustAndSetPosition(t, n, r, i) {
		await w.runExclusive(async (a) => {
			let o = xt({
				frame: {
					x: t,
					y: n,
					width: a.width,
					height: a.height
				},
				originX: r,
				originY: i
			}), s = {
				left: o.x,
				top: o.y,
				right: o.x + o.width,
				bottom: o.y + o.height
			};
			this._attach.enabled && (this._attach.rect = { ...s }), await e.self.__unsafe_setSelfPosition(s, a);
		});
	}
	async setPosition(e) {
		this._attach.enabled && (this._attach.rect = { ...e }), await w.runExclusive(async (t) => {
			await this.__unsafe_setSelfPosition(e, t);
		});
	}
	async focus() {
		await g(p.RequestFocus).catch(() => {});
	}
}, xn = "@seelen/settings";
function Sn() {
	let e = Qt().label, [t, n] = new TextDecoder().decode(wn(e)).split("?");
	if (!t) throw Error("Missing widget id on webview label");
	return [t, n];
}
function Cn(e) {
	let t = {};
	if ("group" in e) for (let n of e.group.items) Object.assign(t, Cn(n));
	else {
		let n = e;
		"key" in n && "defaultValue" in n && (t[n.key] = n.defaultValue);
	}
	return t;
}
function wn(e) {
	let t = atob(e.replaceAll("-", "+").replaceAll("_", "/"));
	return Uint8Array.from(t, (e) => e.charCodeAt(0));
}
// node_modules/@seelen-ui/lib/dist/esm/src/state/theme/mod.js
var Tn = class extends ae {
	static getAsync() {
		return oe(this, p.StateGetThemes);
	}
	static onChange(e) {
		return se(e, this, m.StateThemesChanged);
	}
	applyToDocument(e, t) {
		let n = [];
		for (let t of this.asArray()) e.includes(t.id) && n.push(new En(t));
		n.sort((t, n) => e.indexOf(t.id) - e.indexOf(n.id)), kn();
		for (let e of n) e.applyToDocument(t[e.id]);
	}
}, En = class {
	constructor(e) {
		Object.assign(this, e);
	}
	forEachVariableDefinition(e) {
		On(this.settings, e);
	}
	applyToDocument(e = {}) {
		let t = bn.self.id, n = "";
		this.forEachVariableDefinition((e) => {
			if (!Dn(e.name)) return;
			let t = e.syntax === "<boolean>" ? "<number>" : e.syntax, r = e.syntax === "<boolean>" ? e.initialValue ? "1" : "0" : `${e.initialValue}${"initialValueUnit" in e ? e.initialValueUnit : ""}`;
			n += `
        @property ${e.name} {
          syntax: "${t}";
          inherits: true;
          initial-value: ${r};
        }
      `;
		});
		let r = "theme-" + this.id.toLowerCase().replaceAll("@", "").replaceAll(/[^a-zA-Z0-9\-\_]/g, "_");
		n += `@layer ${r}-shared {\n${this.sharedStyles}\n}\n`;
		let i = Object.entries(e).filter(([e, t]) => Dn(e)).map(([e, t]) => `${e}: ${t || ""};`).join("\n");
		n += `@layer ${r} {\n:root {${i}}\n${this.styles[t] ?? ""}\n}\n`, this.removeFromDocument();
		let a = document.createElement("style");
		a.id = this.id, a.textContent = n, a.setAttribute("data-source", "theme"), document.head.appendChild(a);
	}
	removeFromDocument() {
		document.getElementById(this.id)?.remove();
	}
};
function Dn(e) {
	return /^--[\w\d-]*$/.test(e);
}
function On(e, t) {
	for (let n of e) "group" in n ? On(n.group.items, t) : t(n);
}
function kn() {
	let e = document.querySelectorAll("style[data-source=\"theme\"]");
	for (let t of e) t instanceof HTMLStyleElement && t.remove();
}
// node_modules/@seelen-ui/lib/dist/esm/src/system_state/monitors.js
var An = class extends ae {
	static getAsync() {
		return oe(this, p.SystemGetMonitors);
	}
	static onChange(e) {
		return se(e, this, m.SystemMonitorsChanged);
	}
}, jn = [
	"docked",
	"compact",
	"preview",
	"expanded"
], Mn = [
	"compact",
	"preview",
	"expanded"
], Nn = /* @__PURE__ */ new Set([
	"hover-open",
	"hover-close",
	"wake",
	"idle"
]);
function Pn(e) {
	let t = e?.pinned === !0, n = t && e?.state === "expanded" ? "expanded" : "compact";
	return {
		state: n,
		source: n === "expanded" ? "user" : null,
		pinned: t
	};
}
function Fn(e) {
	return {
		pinned: e.pinned,
		state: e.pinned && e.state === "expanded" ? "expanded" : "compact"
	};
}
function T(e, t, n = "user", r = {}) {
	let i = {
		...e,
		...r,
		state: t,
		source: t === "compact" || t === "docked" ? null : n
	};
	return i.state === e.state && i.source === e.source && i.pinned === e.pinned ? e : i;
}
function In(e, t, n = {}) {
	let { state: r, source: i, pinned: a } = e;
	switch (t) {
		case "hover-open": return r === "compact" && n.hoverPeek !== !1 ? T(e, "preview", "hover") : e;
		case "hover-close": return r === "preview" && i !== "user" ? T(e, "compact") : e;
		case "pill": return r === "expanded" || r === "docked" ? T(e, "compact") : T(e, "expanded", "user");
		case "open": return T(e, "expanded", "user");
		case "outside": return r === "expanded" && a ? e : r === "expanded" || r === "preview" ? T(e, "compact") : e;
		case "escape": return r === "expanded" || r === "preview" ? T(e, "compact") : r === "compact" ? T(e, "docked", null, { pinned: !1 }) : e;
		case "hotkey": return r === "expanded" ? T(e, "compact") : T(e, "expanded", "user");
		case "dock": return T(e, "docked", null, { pinned: !1 });
		case "idle": return r === "compact" && !a ? T(e, "docked") : e;
		case "wake": return r === "docked" ? T(e, "compact") : e;
		case "announce": return r === "compact" || r === "docked" ? T(e, "preview", "announce") : e;
		case "announce-end": return r === "preview" && i === "announce" ? T(e, "compact") : e;
		case "watched": return r === "preview" && i === "announce" ? T(e, "preview", "hover") : e;
		case "pin": return a ? {
			...e,
			pinned: !1
		} : T(e, "expanded", "user", { pinned: !0 });
		case "step-up":
		case "step-down": {
			if (r === "docked") return t === "step-down" ? T(e, "compact") : e;
			let n = Mn.indexOf(r) + (t === "step-down" ? 1 : -1);
			return n < 0 || n >= Mn.length ? e : T(e, Mn[n], "user");
		}
		default: return e;
	}
}
function Ln(e) {
	return jn.indexOf(e) - 1;
}
function Rn({ ui: e, delayMs: t, pointerInside: n, timerRunning: r, stayWhileTimer: i }) {
	return !(!Number.isFinite(t) || t <= 0 || e.state !== "compact" || e.pinned || n || r && i);
}
// src/placement.js
var zn = [
	"top",
	"bottom",
	"left",
	"right",
	"free"
], Bn = Object.freeze({
	edge: "top",
	offset: .5,
	gap: 12,
	monitorId: null,
	anchorX: .5,
	anchorY: .12
}), Vn = (e, t, n) => Math.min(n, Math.max(t, e)), Hn = (e, t) => Number.isFinite(e) ? Vn(e, 0, 1) : t;
function Un(e) {
	let t = e && typeof e == "object" ? e : {}, n = Number(t.gap);
	return {
		edge: zn.includes(t.edge) ? t.edge : Bn.edge,
		offset: Hn(Number(t.offset), Bn.offset),
		gap: Number.isFinite(n) ? Vn(Math.round(n), 0, 200) : Bn.gap,
		monitorId: typeof t.monitorId == "string" && t.monitorId ? t.monitorId : null,
		anchorX: Hn(Number(t.anchorX), Bn.anchorX),
		anchorY: Hn(Number(t.anchorY), Bn.anchorY)
	};
}
function Wn(e) {
	let t = e?.rect;
	return t && [
		t.left,
		t.top,
		t.right,
		t.bottom
	].every(Number.isFinite) && t.right > t.left && t.bottom > t.top;
}
function Gn(e, t) {
	let n = (Array.isArray(e) ? e : []).filter(Wn);
	return n.find((e) => t && e.id === t) || n.find((e) => e.isPrimary) || n[0] || null;
}
function Kn(e, t) {
	let n = (Array.isArray(e) ? e : []).filter(Wn);
	return n.length < 2 ? null : n[(n.findIndex((e) => e.id === t) + 1) % n.length];
}
function qn(e) {
	return e.edge === "free" ? e.anchorY > .55 ? "up" : "down" : {
		top: "down",
		bottom: "up",
		left: "right",
		right: "left"
	}[e.edge];
}
function Jn(e, t, n, r = n) {
	let i = Un(e), a = t.rect, o = Number.isFinite(t.scaleFactor) && t.scaleFactor > 0 ? t.scaleFactor : 1, s = a.right - a.left, c = a.bottom - a.top, l = Math.min(Math.round(n.width * o), s), u = Math.min(Math.round(n.height * o), c), d = i.gap * o, f, p;
	switch (i.edge) {
		case "top":
			f = a.left + i.offset * s - l / 2, p = a.top + d;
			break;
		case "bottom":
			f = a.left + i.offset * s - l / 2, p = a.bottom - d - 48 * o - u;
			break;
		case "left":
			f = a.left + d, p = a.top + i.offset * c - u / 2;
			break;
		case "right":
			f = a.right - d - l, p = a.top + i.offset * c - u / 2;
			break;
		default: {
			let e = Math.round(r.height * o), t = a.top + i.anchorY * c - e / 2;
			f = a.left + i.anchorX * s - l / 2, p = qn(i) === "up" ? t + e - u : t;
		}
	}
	return f = Math.round(Vn(f, a.left, a.right - l)), p = Math.round(Vn(p, a.top, a.bottom - u)), {
		left: f,
		top: p,
		right: f + l,
		bottom: p + u
	};
}
function Yn(e, t, n) {
	return (Array.isArray(e) ? e : []).filter(Wn).find((e) => t >= e.rect.left && t < e.rect.right && n >= e.rect.top && n < e.rect.bottom) || null;
}
function Xn(e, t, n, r, i = r) {
	let a = Math.min(i.height, r.height), o = qn(Un({
		...e,
		edge: "free"
	})) === "up", s = n.x + r.width / 2, c = o ? n.y + r.height - a / 2 : n.y + a / 2, l = Yn(t, s, c) || Gn(t, e.monitorId);
	if (!l) return Un(e);
	let u = l.rect;
	return Un({
		...e,
		edge: "free",
		monitorId: l.id,
		anchorX: (s - u.left) / (u.right - u.left),
		anchorY: (c - u.top) / (u.bottom - u.top)
	});
}
function Zn(e, t) {
	return !!(e && t) && e.left === t.left && e.top === t.top && e.right === t.right && e.bottom === t.bottom;
}
function Qn(e, t = "down") {
	switch (e) {
		case "top": return {
			top: 6,
			right: 16,
			bottom: 24,
			left: 16
		};
		case "bottom": return {
			top: 20,
			right: 16,
			bottom: 6,
			left: 16
		};
		case "left": return {
			top: 16,
			right: 24,
			bottom: 24,
			left: 6
		};
		case "right": return {
			top: 16,
			right: 6,
			bottom: 24,
			left: 24
		};
		default: return t === "up" ? {
			top: 20,
			right: 16,
			bottom: 24,
			left: 16
		} : {
			top: 16,
			right: 16,
			bottom: 24,
			left: 16
		};
	}
}
function $n(e, t, n = 0) {
	return !e || !t ? !1 : t.x >= e.left - n && t.x < e.right + n && t.y >= e.top - n && t.y < e.bottom + n;
}
// src/foreground.js
function er(e, t) {
	return e === "top" || e !== "desktop" && !t;
}
var tr = Object.freeze({
	hwnd: null,
	fullscreenHere: !1,
	maximized: !1
});
function nr(e, t, { ownHwnd: n = 0, monitorId: r = null } = {}) {
	let i = e && typeof e == "object" ? e : tr, a = {
		hwnd: i.hwnd,
		fullscreenHere: !!i.fullscreenHere,
		maximized: !!i.maximized,
		own: !1,
		switched: !1,
		enteredFullscreen: !1,
		maximizedHere: !1
	};
	if (!t || typeof t != "object") return a;
	let o = Number.isFinite(t.hwnd) ? t.hwnd : null, s = o !== i.hwnd;
	if (n && (t.hwnd === n || t.ownerHwnd === n)) return {
		...a,
		hwnd: o,
		own: !0,
		switched: s
	};
	let c = !t.monitor || !r || t.monitor === r, l = c ? t.isFullscreened === !0 : !!i.fullscreenHere, u = c && t.isMaximized === !0 && t.isFullscreened !== !0;
	return {
		hwnd: o,
		fullscreenHere: l,
		maximized: u,
		own: !1,
		switched: s,
		enteredFullscreen: l && !i.fullscreenHere,
		maximizedHere: u && (s || !i.maximized)
	};
}
// src/content.js
var rr = {
	focus: 1500,
	break: 300
}, ir = [
	"today",
	"deadlines",
	"checklist",
	"focus",
	"exam"
], ar = [
	"auto",
	"focus",
	"exam",
	"tasks"
], E = Object.freeze({
	sections: Object.freeze({
		today: !0,
		deadlines: !0,
		checklist: !0,
		focus: !0,
		exam: !0
	}),
	accent: "#3987f6",
	theme: "dark",
	refreshMinutes: 1,
	staleHours: 24,
	hoverPeek: !0,
	autoPeek: !0,
	pillPin: "auto"
}), or = (e, t = 120) => typeof e == "string" ? e.slice(0, t) : "", D = (e) => Number.isFinite(e) ? e : null, sr = (e) => typeof e == "string" && e.length <= 120 ? e : null;
function cr(e) {
	return !e || typeof e != "object" ? null : {
		id: sr(e.id),
		kind: e.kind === "exam" ? "exam" : "homework",
		title: or(e.title) || "Ohne Titel",
		date: /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") ? e.date : null,
		days: D(e.days),
		overdue: e.overdue === !0
	};
}
function lr(e) {
	return !e || typeof e != "object" || !sr(e.id) ? null : {
		id: e.id,
		text: or(e.text) || "Ohne Titel",
		checked: e.checked === !0,
		kind: e.kind === "homework" ? "homework" : "custom"
	};
}
function ur(e) {
	let t = e && typeof e == "object" ? e : {}, n = {};
	for (let e of ir) n[e] = typeof t.sections?.[e] == "boolean" ? t.sections[e] : E.sections[e];
	return {
		sections: n,
		accent: /^#[0-9a-f]{6}$/i.test(t.accent || "") ? t.accent : E.accent,
		theme: ["light", "dark"].includes(t.theme) ? t.theme : E.theme,
		refreshMinutes: [
			1,
			5,
			15
		].includes(t.refreshMinutes) ? t.refreshMinutes : E.refreshMinutes,
		staleHours: [
			6,
			12,
			24,
			48
		].includes(t.staleHours) ? t.staleHours : E.staleHours,
		hoverPeek: typeof t.hoverPeek == "boolean" ? t.hoverPeek : E.hoverPeek,
		autoPeek: typeof t.autoPeek == "boolean" ? t.autoPeek : E.autoPeek,
		pillPin: ar.includes(t.pillPin) ? t.pillPin : E.pillPin
	};
}
function dr(e) {
	return !e || typeof e != "object" ? null : {
		phase: e.phase === "work" ? "work" : e.phase ? "break" : null,
		status: [
			"running",
			"paused",
			"workDone",
			"breakDone"
		].includes(e.status) ? e.status : "idle",
		endsAt: D(e.endsAt),
		remainingMs: D(e.remainingMs),
		durationMs: D(e.durationMs),
		minutesToday: Math.max(0, Math.round(D(e.minutesToday) || 0)),
		task: or(e.task) || null,
		workMinutes: fr(e.workMinutes, 5, 120),
		breakMinutes: fr(e.breakMinutes, 1, 60)
	};
}
function fr(e, t, n) {
	return Number.isFinite(e) && e >= t && e <= n ? Math.round(e) : null;
}
function pr(e) {
	let t = e?.focus;
	return {
		focus: (t?.workMinutes || rr.focus / 60) * 60,
		break: (t?.breakMinutes || rr.break / 60) * 60
	};
}
var mr = "Das sind keine Study-Hub-Daten. In Study Hub auf «Daten kopieren» klicken.";
function hr(e) {
	let t = Date.parse(e?.generatedAt);
	if (!e || e.version !== 1 || !Number.isFinite(t) || !Array.isArray(e.deadlines) || !Number.isFinite(e.openHomeworkCount)) throw Error(mr);
	let n = e.checklist && typeof e.checklist == "object" ? e.checklist : null, r = n ? {
		done: Math.max(0, Math.floor(D(n.done) || 0)),
		total: Math.max(0, Math.floor(D(n.total) || 0)),
		items: Array.isArray(n.items) ? n.items.slice(0, 8).map(lr).filter(Boolean) : null
	} : null;
	return {
		version: 1,
		generatedAt: new Date(t).toISOString(),
		startHere: cr(e.startHere),
		nextExam: cr(e.nextExam),
		openHomeworkCount: Math.max(0, Math.floor(e.openHomeworkCount)),
		deadlines: e.deadlines.slice(0, 3).map(cr).filter(Boolean),
		today: Array.isArray(e.today) ? e.today.slice(0, 5).map(cr).filter(Boolean) : null,
		checklist: r,
		focus: dr(e.focus),
		display: ur(e.display)
	};
}
function gr(e = /* @__PURE__ */ new Date()) {
	let t = (e) => String(e).padStart(2, "0");
	return e.getFullYear() + "-" + t(e.getMonth() + 1) + "-" + t(e.getDate());
}
function O(e, t = /* @__PURE__ */ new Date()) {
	if (e?.date) {
		let [n, r, i] = e.date.split("-").map(Number), a = new Date(n, r - 1, i), o = new Date(t.getFullYear(), t.getMonth(), t.getDate());
		return Math.round((a - o) / 864e5);
	}
	return e?.days ?? null;
}
function _r(e) {
	return e == null ? "ohne Datum" : e < -1 ? Math.abs(e) + " Tage überfällig" : e === -1 ? "seit gestern" : e === 0 ? "heute" : e === 1 ? "morgen" : "in " + e + " Tagen";
}
function vr(e) {
	return e == null ? "" : e < 0 ? "!" : e === 0 ? "heute" : e + "T";
}
function yr(e) {
	let t = Math.max(0, Math.floor(e));
	return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}
function k(e, t = Date.now()) {
	let n = e?.focus;
	if (!n || n.status !== "running" || !n.endsAt) return null;
	let r = Math.ceil((n.endsAt - t) / 1e3);
	return r > 0 ? {
		...n,
		remaining: r
	} : null;
}
function br(e, t = /* @__PURE__ */ new Date()) {
	return e?.today ?? (e?.deadlines || []).filter((e) => e.kind === "homework" && (O(e, t) ?? 1) <= 0);
}
function xr(e, t = {}) {
	let n = e?.checklist?.items;
	return n ? n.map((e) => {
		let n = Object.hasOwn(t, e.id) ? t[e.id] : e.checked;
		return {
			...e,
			checked: n,
			pending: n !== e.checked
		};
	}) : null;
}
function Sr(e, t = {}) {
	return (e?.checklist?.items || []).filter((e) => Object.hasOwn(t, e.id) && t[e.id] !== e.checked).map((e) => ({
		id: e.id,
		checked: t[e.id]
	}));
}
function Cr(e) {
	let t = e.map((e) => encodeURIComponent(e.id) + "~" + +!!e.checked).join(",");
	return "/?widget-check=" + encodeURIComponent(t);
}
function wr({ snapshot: e, timer: t, pin: n = "auto", now: r = /* @__PURE__ */ new Date(), pending: i = {} }) {
	let a = k(e, r.getTime());
	if (a || t?.running) {
		let n = a ? a.remaining : t.remaining, r = a ? a.phase !== "work" : t.mode === "break", i = a?.task || e?.focus?.task;
		return {
			tone: "live",
			text: r ? "Pause" : i || "Fokus",
			side: yr(n),
			short: yr(n)
		};
	}
	if (!e) return {
		tone: "muted",
		text: "Study Hub",
		side: "Strg+V",
		short: "SH"
	};
	let o = e.nextExam, s = o ? O(o, r) : null, c = xr(e, i), l = new Set((c || []).filter((e) => e.checked).map((e) => e.id)), u = br(e, r).filter((e) => !(e.id && (l.has(e.id) || l.has("hw:" + e.id)))), d = u.filter((e) => (O(e, r) ?? 0) < 0), f = e.checklist, p = c ? c.filter((e) => e.checked).length : f?.done || 0, m = c ? c.length : f?.total || 0, h = m ? Math.max(0, m - p) : u.length;
	if (n === "focus") {
		let n = t || {
			mode: "focus",
			remaining: pr(e).focus
		};
		return {
			tone: "calm",
			text: n.mode === "break" ? "Pause bereit" : "Fokus bereit",
			side: yr(n.remaining),
			short: yr(n.remaining)
		};
	}
	return n === "exam" ? o && s !== null && s >= 0 ? {
		tone: s <= 3 ? "soon" : "calm",
		text: o.title,
		side: s === 0 ? "heute" : _r(s),
		short: vr(s)
	} : {
		tone: "done",
		text: "Keine Prüfung geplant",
		side: "",
		short: "–"
	} : n === "tasks" ? d.length ? {
		tone: "warn",
		text: e.openHomeworkCount + " offen",
		side: d.length + " überfällig",
		short: String(e.openHomeworkCount)
	} : {
		tone: h ? "calm" : "done",
		text: e.openHomeworkCount + " offen",
		side: m ? p + "/" + m + " heute" : "",
		short: String(e.openHomeworkCount)
	} : d.length ? {
		tone: "warn",
		text: d.length > 1 ? d.length + " überfällig" : d[0].title,
		side: d.length > 1 ? "" : "überfällig",
		short: "!" + d.length
	} : o && s !== null && s >= 0 && s <= 3 ? {
		tone: "soon",
		text: o.title,
		side: s === 0 ? "Prüfung heute" : "Prüfung " + _r(s),
		short: vr(s)
	} : u.length ? {
		tone: "soon",
		text: u.length > 1 ? u.length + " heute fällig" : u[0].title,
		side: u.length > 1 ? "" : "heute",
		short: String(u.length)
	} : h > 0 ? {
		tone: "calm",
		text: h === 1 ? "1 Punkt offen" : h + " Punkte offen",
		side: "heute",
		short: String(h)
	} : {
		tone: "idle",
		text: "Study Hub",
		side: "",
		short: "SH"
	};
}
// src/link.js
var Tr = "/widget-bridge.html";
function Er(e) {
	try {
		let t = new URL(String(e));
		return ["https:", "http:"].includes(t.protocol) ? {
			url: t.origin + Tr,
			origin: t.origin
		} : null;
	} catch {
		return null;
	}
}
function Dr(e, t) {
	switch (e) {
		case "ready": return t === "cloud" ? "Live" : "Live (Browser)";
		case "connecting": return "Verbinde …";
		case "needs-login":
		case "needs-consent": return "Verbinden …";
		case "offline": return "Offline";
		case "error": return "Verbindung gestört";
		default: return "";
	}
}
function Or(e, t = Date.now()) {
	let n = e?.focus;
	if (!n || ![
		"running",
		"paused",
		"workDone",
		"breakDone"
	].includes(n.status)) return null;
	let r = Number(n.durationMs) || 0, i;
	if (n.status === "running") {
		if (!n.endsAt) return null;
		i = Math.max(0, Math.ceil((n.endsAt - t) / 1e3));
	} else i = n.status === "paused" ? Math.max(0, Math.ceil((Number(n.remainingMs) || 0) / 1e3)) : 0;
	return {
		status: n.status,
		phase: n.phase,
		remaining: i,
		durationMs: r
	};
}
function kr(e) {
	return e ? e.status === "running" ? {
		action: "pause",
		icon: "pause",
		label: "Pausieren"
	} : e.status === "paused" ? {
		action: "resume",
		icon: "play",
		label: "Fortsetzen"
	} : e.status === "workDone" ? {
		action: "break",
		icon: "play",
		label: "Pause starten"
	} : {
		action: "next",
		icon: "play",
		label: "Nächste Runde"
	} : {
		action: "start",
		icon: "play",
		label: "Fokus starten"
	};
}
function Ar(e) {
	if (!e) return "";
	let t = e.phase === "work" ? "Fokus" : "Pause";
	return e.status === "running" ? t + " läuft" : e.status === "paused" ? t + " pausiert" : e.status === "workDone" ? "Runde geschafft" : "Pause vorbei";
}
var jr = 18e4;
function Mr(e) {
	return Math.min(3e5, 15e3 * 2 ** Math.min(Number.isFinite(e) && e > 0 ? Math.floor(e) : 0, 10));
}
function Nr({ lastHeardAt: e, now: t = Date.now(), silenceMs: n = jr }) {
	return e > 0 && t - e > n;
}
function Pr(e) {
	return e === "error" || e === "offline";
}
function Fr({ appUrl: e, container: t, onMessage: n, onTimeout: r, timeoutMs: i = 15e3 }) {
	let a = Er(e);
	if (!a || typeof document > "u") return null;
	let o = document.createElement("iframe");
	o.className = "bridge-frame", o.title = "Verbindung zu Study Hub", o.src = a.url, o.setAttribute("aria-hidden", "true"), o.tabIndex = -1;
	let s = !1, c = 0, l = setTimeout(() => {
		s || r?.();
	}, i), u = (e) => {
		e.source === o.contentWindow && e.origin === a.origin && e.data?.type === "studyhub:bridge" && (s = !0, c = Date.now(), clearTimeout(l), n(e.data));
	};
	window.addEventListener("message", u), o.addEventListener("load", () => d({ cmd: "hello" })), t.append(o);
	function d(e) {
		o.contentWindow?.postMessage({
			type: "studyhub:bridge-cmd",
			...e
		}, a.origin);
	}
	return {
		origin: a.origin,
		send: d,
		lastHeardAt: () => c,
		setVisible(e) {
			o.classList.toggle("visible", !!e), o.setAttribute("aria-hidden", e ? "false" : "true"), o.tabIndex = e ? 0 : -1, d({
				cmd: "show-ui",
				visible: !!e
			});
		},
		destroy() {
			clearTimeout(l), window.removeEventListener("message", u), o.remove();
		}
	};
}
// index.js
var Ir = "3.2.1", A = (e) => document.getElementById(e), Lr = "https://em-vs-study-hub.vercel.app", Rr = "studyhub-seelen-snapshot-v1", zr = "studyhub-seelen-timer-v1", Br = "studyhub-seelen-ui-state-v3", Vr = "studyhub-seelen-announced-v1", Hr = "studyhub-seelen-place-v1", Ur = "studyhub-seelen-pending-v1", Wr = 340, Gr = 40, Kr = 168, qr = 300, Jr = 44, Yr = 104, Xr = 36, Zr = 5, Qr = 220, $r = 450, ei = 150, ti = 6e3, ni = 120, ri = 24, ii = 4, j = null;
try {
	j = bn.self;
} catch {
	j = null;
}
var M = !!j, N = {
	appUrl: Lr,
	edge: "top",
	offset: .5,
	gap: 12,
	monitorMode: "last",
	collapseMs: M ? 3e3 : 0,
	hoverPeek: !0,
	stayWhileTimer: !0,
	layer: "auto",
	dockOnMaximized: !1,
	shadow: "soft",
	motion: "system",
	liveLink: !0
}, P = {
	channel: null,
	state: "off",
	mode: null,
	email: null,
	sheet: !1,
	attempts: 0,
	retry: 0,
	refreshedAt: 0
}, F = null, I = null, L = {}, ai = null, oi = null, si = null, ci = null, li = !1, ui = !1, di = null, fi = !1;
function R(e, t) {
	try {
		let n = localStorage.getItem(e);
		return n ? JSON.parse(n) : t;
	} catch {
		return t;
	}
}
function z(e, t) {
	if (M || e === Rr) try {
		localStorage.setItem(e, JSON.stringify(t));
	} catch (t) {
		console.warn("[StudyHub] could not save", e, t);
	}
}
function pi() {
	try {
		let e = R(Rr, null);
		return e ? hr(e) : null;
	} catch {
		return null;
	}
}
function B() {
	return pr(F);
}
function mi() {
	let e = B(), t = {
		mode: "focus",
		remaining: e.focus,
		running: !1,
		endsAt: null
	}, n = R(zr, null);
	if (!n || !["focus", "break"].includes(n.mode)) return t;
	let r = Number(n.endsAt);
	if (n.running === !0 && Number.isFinite(r)) {
		let t = Math.max(0, Math.ceil((r - Date.now()) / 1e3));
		if (t > 0) return {
			mode: n.mode,
			remaining: t,
			running: !0,
			endsAt: r
		};
		let i = n.mode === "focus" ? "break" : "focus";
		return {
			mode: i,
			remaining: e[i],
			running: !1,
			endsAt: null
		};
	}
	let i = e[n.mode], a = Number.isFinite(n.remaining) ? Math.min(i, Math.max(0, Math.floor(n.remaining))) : i;
	return {
		mode: n.mode,
		remaining: a,
		running: !1,
		endsAt: null
	};
}
function hi() {
	let e = R(Ur, null);
	return !e || typeof e != "object" ? {} : Object.fromEntries(Object.entries(e).filter(([, e]) => typeof e == "boolean"));
}
function gi() {
	let e = F?.checklist?.items || [], t = {};
	for (let [n, r] of Object.entries(L)) {
		let i = e.find((e) => e.id === n);
		i && i.checked !== r && (t[n] = r);
	}
	L = t, z(Ur, L);
}
function _i() {
	let e = B();
	!I.running && I.remaining === I.full && (I.remaining = e[I.mode]), I.full = e[I.mode];
}
function vi(e, t, { keepDisplay: n = !1 } = {}) {
	let r = typeof e == "string" ? JSON.parse(e) : e, i = F?.display;
	return F = hr(r), n && i && (F = {
		...F,
		display: i
	}), di = null, z(Rr, F), gi(), _i(), Pa(), Ja(), (k(F) || V()) && Ha(), t && Bi("Daten übernommen (Stand " + ki(F.generatedAt) + ")."), F;
}
function V() {
	return P.state === "ready" && !!P.channel;
}
function yi(e) {
	if (P.state = [
		"ready",
		"needs-login",
		"needs-consent",
		"error"
	].includes(e.status) ? e.status : "error", P.attempts = 0, clearTimeout(P.retry), P.mode = e.mode || null, P.email = e.email || null, e.status === "ready" && e.snapshot) {
		try {
			vi(e.snapshot, null, { keepDisplay: !!e.keepDisplay });
		} catch (e) {
			console.warn("[StudyHub] bridge snapshot rejected", e);
		}
		P.sheet && Ti(!1);
	}
	Ei(), Fa();
}
function bi() {
	clearTimeout(P.retry), P.channel?.destroy(), P.channel = null;
	let e = !M && new URLSearchParams(window.location.search).has("link");
	!N.liveLink || !M && !e ? (P.state = "off", Ei()) : (P.state = "connecting", P.channel = Fr({
		appUrl: N.appUrl,
		container: A("bridge-slot"),
		onMessage: yi,
		onTimeout: () => xi()
	}), P.channel || (P.state = "off"), Ei());
}
function xi() {
	P.state = navigator.onLine === !1 ? "offline" : "error", Ei(), Fa(), Si();
}
function Si() {
	clearTimeout(P.retry), N.liveLink && Pr(P.state) && (P.retry = setTimeout(() => {
		!P.sheet && Pr(P.state) && (P.attempts += 1, bi());
	}, Mr(P.attempts)));
}
function Ci() {
	P.channel && P.state !== "connecting" && !Pr(P.state) && Nr({ lastHeardAt: P.channel.lastHeardAt?.() || 0 }) && xi();
}
function wi() {
	!V() || Date.now() - P.refreshedAt < 6e4 || (P.refreshedAt = Date.now(), P.channel.send({ cmd: "refresh" }));
}
function Ti(e) {
	P.sheet = !!e && !!P.channel, A("bridge-sheet").hidden = !P.sheet, P.channel?.setVisible(P.sheet), P.sheet ? K("open") : Pr(P.state) && Si(), Q();
}
function Ei() {
	let e = A("link-state"), t = Dr(P.state, P.mode);
	e.hidden = !t, e.textContent = t, e.dataset.state = P.state, e.title = P.state === "ready" ? P.mode === "cloud" ? "Live mit Study Hub verbunden" + (P.email ? " (" + P.email + ")" : "") + ". Klick: Verbindung" : "Live mit Study Hub in diesem Browser verbunden" : P.state === "needs-login" || P.state === "needs-consent" ? "Einmal anmelden, dann kommen Daten und Timer live" : "Study Hub ist nicht erreichbar. Die letzten Daten bleiben sichtbar.";
}
function Di(e) {
	P.channel?.send({
		cmd: "timer",
		action: e
	});
}
var Oi = new Intl.DateTimeFormat("de-CH", {
	weekday: "short",
	day: "numeric",
	month: "short"
});
function ki(e) {
	return new Date(e).toLocaleTimeString("de-CH", {
		hour: "2-digit",
		minute: "2-digit"
	});
}
function H() {
	return F?.display || ur(null);
}
function Ai() {
	return F ? (Date.now() - Date.parse(F.generatedAt)) / 36e5 >= H().staleHours : !1;
}
var ji = (() => {
	try {
		return window.matchMedia("(prefers-reduced-motion: reduce)");
	} catch {
		return null;
	}
})();
function Mi() {
	return N.motion === "reduced" || fi ? !0 : N.motion !== "full" && !!ji?.matches;
}
function Ni() {
	let e = document.documentElement;
	e.dataset.motion = Mi() ? "reduced" : "full", e.dataset.shadow = N.shadow, e.dataset.theme = H().theme, e.style.setProperty("--accent", H().accent);
}
ji?.addEventListener?.("change", Ni);
var U = Pn(R(Br, null)), Pi = 0, W = {
	hoverOpen: 0,
	hoverClose: 0,
	announce: 0,
	wake: 0,
	idle: 0,
	dwell: 0
}, Fi = !1, Ii = !1;
function G(e) {
	clearTimeout(W[e]), W[e] = 0;
}
function Li() {
	for (let e of Object.keys(W)) G(e);
}
function K(e) {
	let t = In(U, e, { hoverPeek: N.hoverPeek });
	if (t === U) return !1;
	let n = t.state !== U.state;
	return U = t, n && (Li(), Pi = Date.now()), zi(), z(Br, Fn(U)), n && (Q(), U.state === "compact" && Gi(), U.state === "expanded" && wi()), !0;
}
function Ri(e, t) {
	if (!Nn.has(e)) return K(e);
	let n = ni - (Date.now() - Pi);
	return n > 0 ? (G("dwell"), W.dwell = setTimeout(() => {
		t() && Ri(e, t);
	}, n), !1) : K(e);
}
function zi() {
	let e = A("sh"), t = Ln(U.state);
	e.dataset.state = U.state, e.dataset.source = U.source || "", e.classList.toggle("pinned", U.pinned), A("peek").inert = t < 1, A("panel").inert = t < 2, A("island").inert = t < 0, A("peek").setAttribute("aria-hidden", String(t < 1)), A("panel").setAttribute("aria-hidden", String(t < 2)), A("pill").setAttribute("aria-expanded", String(t > 0)), A("handle").tabIndex = t < 0 ? 0 : -1, A("pin").setAttribute("aria-pressed", String(U.pinned)), A("pin").querySelector("span").textContent = U.pinned ? "Angeheftet" : "Anheften";
	let n = document.activeElement;
	n && n !== document.body && (t < 1 && A("peek").contains(n) || t < 2 && A("panel").contains(n) || t < 0 && A("island").contains(n)) && A(t < 0 ? "handle" : "pill").focus({ preventScroll: !0 });
}
function Bi(e, t = !1) {
	e && $(e, t), K("announce") && (W.announce = setTimeout(() => {
		q() || K("announce-end");
	}, ti));
}
var Vi = null, Hi = !1;
function Ui() {
	try {
		return A("island").matches(":hover") || A("sh").matches(":hover");
	} catch {
		return !1;
	}
}
function q() {
	return Ui() ? !0 : !!(Vi && Date.now() - Vi.t < 1500 && Hi);
}
function Wi() {
	U.state === "compact" && Gi();
}
function Gi() {
	G("idle"), N.collapseMs > 0 && U.state === "compact" && (W.idle = setTimeout(Ki, N.collapseMs));
}
function Ki() {
	let e = !!(I?.running || k(F));
	Rn({
		ui: U,
		delayMs: N.collapseMs,
		pointerInside: q() || X.active,
		timerRunning: e,
		stayWhileTimer: N.stayWhileTimer
	}) ? Ri("idle", () => U.state === "compact" && !q()) : U.state === "compact" && Gi();
}
function qi() {
	U.state !== "compact" || Fi || Ii || !N.hoverPeek || X.active || (W.hoverOpen ||= setTimeout(() => {
		W.hoverOpen = 0, q() && !X.active && Ri("hover-open", () => q() && !Fi && !Ii);
	}, Qr));
}
function Ji() {
	Fi = !1, Ii = !1, G("hoverOpen"), G("wake"), U.state === "preview" && U.source !== "user" && (G("hoverClose"), W.hoverClose = setTimeout(() => Ri("hover-close", () => !q()), $r)), Wi();
}
function Yi() {
	U.state !== "docked" || W.wake || (W.wake = setTimeout(() => {
		W.wake = 0, Ii = !0, Ri("wake", () => U.state === "docked");
	}, ei));
}
A("island").addEventListener("pointerenter", (e) => {
	e.pointerType === "touch" || X.active || (G("hoverClose"), U.state === "preview" && U.source === "announce" ? (G("announce"), K("watched")) : (Wi(), qi()));
}), A("island").addEventListener("pointerleave", () => {
	Ui() || Ji();
}), document.documentElement.addEventListener("pointerenter", () => {
	U.state === "docked" && Yi();
}), document.documentElement.addEventListener("pointerleave", () => {
	Ji();
}), document.addEventListener("pointermove", () => Wi(), { passive: !0 }), A("handle").addEventListener("click", () => {
	Ii = !0, K("wake");
}), A("pill").addEventListener("click", () => {
	if (X.suppressClick) return;
	let e = U.state === "expanded";
	K("pill"), e ? Fi = !0 : Zi();
}), A("peek").addEventListener("click", (e) => {
	U.state !== "preview" || e.target.closest("button, a, label, textarea, input") || (K("open"), Zi());
}), A("island").addEventListener("pointerdown", () => Wi()), document.addEventListener("pointerdown", (e) => {
	!A("island").contains(e.target) && !A("handle").contains(e.target) && K("outside");
}), window.addEventListener("blur", () => {
	ui || X.active || (Fi = !1, K("outside"));
}), window.addEventListener("focus", () => {
	setTimeout(() => {
		ui = !1;
	}, 300);
});
var Xi = !1;
function Zi() {
	M && j.focus().then(() => {
		Xi = !0;
	}, (e) => {
		Xi || console.warn("[StudyHub] keyboard focus refused", e);
	});
}
var Qi = {
	f: () => Wa(),
	o: () => La(),
	p: () => $i(),
	h: () => K("dock"),
	m: () => ra()
};
document.addEventListener("keydown", (e) => {
	Wi();
	let t = e.target.closest?.("textarea, input");
	if (e.key === "Escape") {
		if (t && e.target.id === "paste-box") {
			qa(), e.preventDefault();
			return;
		}
		K("escape") && e.preventDefault();
		return;
	}
	if (t || e.altKey || e.ctrlKey || e.metaKey) return;
	if (e.key === "ArrowDown" || e.key === "ArrowUp") {
		if (e.target !== A("pill") && e.target !== A("handle")) return;
		e.preventDefault();
		let t = qn(Y()) === "up" ? "ArrowUp" : "ArrowDown";
		K(e.key === t ? "step-down" : "step-up");
		return;
	}
	let n = Qi[e.key.toLowerCase()];
	n && !e.repeat && U.state !== "docked" && (e.preventDefault(), n());
});
function $i() {
	K("pin"), $(U.pinned ? "Angeheftet: bleibt offen, bis du es schliesst." : "Nicht mehr angeheftet.");
}
var J = [], ea = null;
function Y() {
	let e = R(Hr, {}) || {}, t = N.monitorMode === "primary" ? null : e.monitorId;
	return Un({
		...e,
		monitorId: t,
		edge: ea || N.edge,
		offset: N.offset,
		gap: N.gap
	});
}
function ta() {
	return Gn(J, Y().monitorId);
}
function na(e) {
	z(Hr, {
		...R(Hr, {}) || {},
		...e
	});
}
function ra() {
	let e = Kn(J, ta()?.id);
	e && (na({ monitorId: e.id }), Sa(), N.monitorMode === "primary" && $("In Seelen ist «Hauptbildschirm» gewählt. Dort auf «Zuletzt gewählt» stellen.", !0), Z = null, Q(), $("Auf Bildschirm " + (J.indexOf(e) + 1) + " verschoben."));
}
function ia() {
	let e = Y(), t = A("sh"), n = qn(e);
	t.dataset.edge = e.edge, t.dataset.grow = n;
	let r = Qn(e.edge, n);
	t.style.padding = `${r.top}px ${r.right}px ${r.bottom}px ${r.left}px`, A("move-screen").hidden = J.length < 2, A("seelen-settings").hidden = !M;
}
var X = {
	start: null,
	active: !1,
	suppressClick: !1,
	settle: 0
};
A("pill").addEventListener("pointerdown", (e) => {
	e.button === 0 && M && Y().edge === "free" && (X.start = {
		x: e.screenX,
		y: e.screenY
	});
}), A("pill").addEventListener("pointermove", (e) => {
	X.start && !X.active && e.buttons & 1 && (Math.hypot(e.screenX - X.start.x, e.screenY - X.start.y) < ii || (X.start = null, X.active = !0, X.suppressClick = !0, Li(), U.state !== "compact" && K("outside"), j.window.startDragging().catch((e) => {
		console.warn("[StudyHub] dragging not allowed", e), $("Ziehen erlaubt diese Seelen-Version nicht. Position in den Seelen-Einstellungen wählen.", !0), aa();
	})));
}), window.addEventListener("pointerup", () => {
	X.start = null, setTimeout(() => {
		X.suppressClick = !1;
	}, 0);
});
function aa() {
	X.active = !1, X.start = null, setTimeout(() => {
		X.suppressClick = !1;
	}, 250), Gi();
}
async function oa() {
	try {
		let e = await j.window.outerPosition(), t = ta()?.scaleFactor || 1, n = Yn(J, e.x + 1, e.y + 1)?.scaleFactor || t, r = Z ? {
			width: (Z.right - Z.left) / t,
			height: (Z.bottom - Z.top) / t
		} : {
			width: 0,
			height: 0
		}, i = ca || r, a = (e) => ({
			width: Math.round(e.width * n),
			height: Math.round(e.height * n)
		}), o = Xn(Y(), J, e, a(r), a(i));
		na({
			monitorId: o.monitorId,
			anchorX: o.anchorX,
			anchorY: o.anchorY
		});
	} catch (e) {
		console.warn("[StudyHub] could not read the new position", e);
	}
	aa(), Z = null, Q();
}
var Z = null, sa = null, ca = null, la = 0, ua = null, da = Kr;
function fa() {
	let e = A("pill"), t = e.cloneNode(!0);
	t.removeAttribute("id"), t.classList.add("probe"), e.parentElement.append(t);
	let n = Math.ceil(t.getBoundingClientRect().width) + 4;
	return t.remove(), Math.min(qr, Math.max(Kr, Math.ceil(n / 8) * 8));
}
function pa(e) {
	return Math.ceil(e.scrollHeight);
}
function Q() {
	ia();
	let e = Ln(U.state), t = Y(), n = t.edge === "left" || t.edge === "right", r = ta(), i = r ? (r.rect.bottom - r.rect.top) / (r.scaleFactor || 1) : window.screen?.availHeight || 900;
	document.documentElement.style.setProperty("--scroll-max", Math.max(160, Math.min(420, Math.round(i * .62) - 200)) + "px");
	let a = e >= 1 ? pa(A("peek")) : 0, o = e >= 2 ? pa(A("panel")) : 0;
	A("peek").style.height = a + "px", A("panel").style.height = o + "px";
	let s, c;
	e < 0 ? (s = n ? Zr : Xr, c = n ? Xr : Zr) : e === 0 ? (s = n ? Jr : fa(), c = n ? Yr : Gr) : (s = Wr, c = Gr + a + o);
	let l = A("sh");
	l.style.setProperty("--island-w", s + "px"), l.style.setProperty("--island-h", c + "px"), e === 0 && !n && (da = s);
	let u = Qn(t.edge, qn(t)), d = u.left + u.right, f = u.top + u.bottom;
	ma({
		width: s + d,
		height: c + f
	}, {
		width: (n ? Jr : da) + d,
		height: (n ? Yr : Gr) + f
	});
}
function ma(e, t) {
	let n = ++la;
	clearTimeout(ua);
	let r = sa || e, i = {
		width: Math.max(r.width, e.width),
		height: Math.max(r.height, e.height)
	};
	sa = e, ca = t, ha(i, t), (i.width !== e.width || i.height !== e.height) && (ua = setTimeout(() => {
		n === la && ha(e, t);
	}, Mi() ? 0 : 380));
}
function ha(e, t) {
	if (!M) {
		window.parent !== window && window.parent.postMessage({
			type: "studyhub:size",
			width: e.width,
			height: e.height,
			edge: Y().edge
		}, window.location.origin);
		return;
	}
	if (!li || X.active) return;
	let n = ta();
	if (!n) return;
	let r = Jn(Y(), n, e, t);
	Zn(r, Z) || (Z = r, j.setPosition(r).catch((e) => console.warn("[StudyHub] move failed", e)));
}
var ga = !1, _a = tr, va = null, ya = !1, ba = !1;
async function xa() {
	if (!M || ya) return;
	let e = er(N.layer, ga);
	if (va !== e) {
		ya = !0;
		try {
			await j.window.setAlwaysOnTop(e), va = e;
		} catch (t) {
			ba || (console.warn("[StudyHub] layer change refused", t), e && $("Diese Seelen-Version lässt das Widget nicht über andere Fenster.", !0)), ba = !0;
			return;
		} finally {
			ya = !1;
		}
		er(N.layer, ga) !== va && xa();
	}
}
function Sa() {
	_a = {
		..._a,
		fullscreenHere: !1,
		maximized: !1
	}, ga && (ga = !1, xa());
}
function Ca() {
	try {
		_(m.GlobalFocusChanged, ({ payload: e }) => {
			let t = j?.windowId || 0, n = nr(_a, e, {
				ownHwnd: t,
				monitorId: ta()?.id || null
			});
			_a = n, n.own || (ga = n.fullscreenHere, n.enteredFullscreen && K("dock"), xa(), N.dockOnMaximized && n.maximizedHere && U.state === "compact" && K("idle"), t && n.switched && !X.active && !ui && !q() && K("outside"));
		});
	} catch (e) {
		console.warn("[StudyHub] focus events unavailable", e);
	}
}
var wa = 0;
function Ta() {
	try {
		_(m.GlobalMouseMove, ({ payload: e }) => {
			Array.isArray(e) && (Vi = {
				x: e[0],
				y: e[1],
				t: Date.now()
			}, wa ||= requestAnimationFrame(() => {
				wa = 0, Ea();
			}));
		});
	} catch (e) {
		console.warn("[StudyHub] global mouse unavailable", e);
	}
}
function Ea() {
	if (!Z || !Vi) return;
	let e = ta()?.scaleFactor || 1, t = Hi;
	if (Hi = $n(Z, Vi, 0), U.state === "docked") {
		if (va === !1 && N.layer === "auto" && ga) {
			G("wake");
			return;
		}
		$n(Z, Vi, ri * e) ? Yi() : G("wake");
	} else Hi ? (Wi(), G("hoverClose"), t || qi()) : t && Ji();
}
function Da(e, t) {
	let n = document.createElement("li");
	n.className = "empty", n.textContent = t, e.append(n);
}
function Oa(e) {
	let t = O(e), n = document.createElement("li"), r = document.createElement("button");
	r.type = "button", r.className = "row", r.title = e.title + " · in Study Hub öffnen", r.addEventListener("click", () => La(e.kind === "exam" ? "/exams" : "/homework"));
	let i = document.createElement("span");
	i.className = "row-dot" + (e.kind === "exam" ? " exam" : "") + (t !== null && t < 0 ? " overdue" : "");
	let a = document.createElement("span");
	a.className = "row-title", a.textContent = e.title;
	let o = document.createElement("span");
	return o.className = "row-due" + (t !== null && t < 0 ? " overdue" : ""), o.textContent = e.kind === "exam" ? "Prüfung " + _r(t) : _r(t), r.append(i, a, o), n.append(r), n;
}
function ka(e) {
	let t = document.createElement("li"), n = document.createElement("button");
	n.type = "button", n.className = "row check" + (e.checked ? " is-checked" : "") + (e.pending ? " is-pending" : ""), n.setAttribute("role", "checkbox"), n.setAttribute("aria-checked", String(e.checked)), n.addEventListener("click", () => Aa(e.id));
	let r = document.createElement("span");
	r.className = "box", r.setAttribute("aria-hidden", "true"), r.innerHTML = "<svg viewBox=\"0 0 24 24\"><path d=\"M5 12.5l4.5 4.5L19 7.5\" /></svg>";
	let i = document.createElement("span");
	if (i.className = "row-title", i.textContent = e.text, n.append(r, i), e.pending) {
		let e = document.createElement("span");
		e.className = "row-due", e.textContent = "neu", n.append(e);
	}
	return t.append(n), t;
}
function Aa(e) {
	let t = F?.checklist?.items?.find((t) => t.id === e);
	if (!t) return;
	let n = !(Object.hasOwn(L, e) ? L[e] : t.checked);
	n === t.checked ? delete L[e] : L[e] = n, z(Ur, L), V() && P.channel.send({
		cmd: "check",
		id: e,
		kind: t.kind,
		checked: n
	}), ja(), Na(), Q();
}
function ja() {
	let e = H(), t = A("today-list");
	t.replaceChildren();
	let n = xr(F, L);
	if (n && e.sections.checklist) {
		let e = n.filter((e) => e.checked).length;
		A("today-count").textContent = n.length ? e + " von " + n.length : "", n.length ? n.forEach((e) => t.append(ka(e))) : Da(t, "Heute steht nichts an.");
	} else {
		let e = br(F);
		A("today-count").textContent = e.length ? String(e.length) : "", e.length ? e.forEach((e) => t.append(Oa(e))) : Da(t, "Heute ist nichts fällig.");
	}
	let r = Sr(F, L);
	A("sync").hidden = !r.length, A("sync-text").textContent = r.length === 1 ? "1 Änderung noch nicht in Study Hub" : r.length + " Änderungen noch nicht in Study Hub";
}
function Ma() {
	let e = H(), t = A("deadline-list");
	t.replaceChildren();
	let n = (F?.deadlines || []).filter((e) => (O(e) ?? 1) > 0);
	e.sections.exam || (n = n.filter((e) => e.kind !== "exam"));
	let r = F?.nextExam;
	e.sections.exam && r && !n.some((e) => e.kind === "exam" && e.title === r.title && e.date === r.date) && (n = [...n, {
		...r,
		kind: "exam"
	}]), A("open-count").textContent = F ? F.openHomeworkCount + " offen" : "", n.length ? n.slice(0, 4).forEach((e) => t.append(Oa(e))) : Da(t, "Keine weiteren Fristen.");
}
function Na() {
	let e = wr({
		snapshot: F,
		timer: I,
		pin: H().pillPin,
		pending: L
	}), t = A("sh");
	t.dataset.tone = e.tone, t.classList.toggle("stale", Ai());
	let n = A("pill-text").textContent !== e.text;
	return A("pill-text").textContent = e.text, A("pill-side").textContent = e.side, A("pill-short").textContent = e.short, A("pill").title = e.side ? e.text + " · " + e.side : e.text, A("pill").setAttribute("aria-label", "Study Hub: " + A("pill").title), A("handle").setAttribute("aria-label", "Study Hub einblenden: " + A("pill").title), n && e.tone !== "live" && (A("pill").classList.remove("swap"), A("pill").offsetWidth, A("pill").classList.add("swap")), n;
}
function Pa() {
	Ni();
	let e = H(), t = F?.startHere, n = t ? O(t) : null, r = n !== null && n < 0;
	A("next-label").textContent = t ? r ? "Überfällig" : t.kind === "exam" ? "Prüfung" : "Als Nächstes" : "Als Nächstes", A("next-label").classList.toggle("overdue", r), A("next-title").textContent = t ? t.title : F ? "Nichts Dringendes" : "Noch keine Daten", A("next-meta").textContent = t ? [t.date ? Oi.format(/* @__PURE__ */ new Date(t.date + "T00:00:00")) : null, _r(n)].filter(Boolean).join(" · ") : F ? "Keine offenen Aufgaben und keine Prüfung in Sicht." : "In Study Hub «Daten kopieren», dann hier Strg+V.";
	let i = xr(F, L), a = F?.checklist, o = i ? i.filter((e) => e.checked).length : a?.done || 0, s = i ? i.length : a?.total || 0, c = s ? Math.round(o / s * 100) : 0;
	A("ring").hidden = !a || !s || !e.sections.checklist, A("ring-value").style.strokeDashoffset = String(94.25 * (1 - c / 100)), A("ring-text").textContent = s ? o + "/" + s : "", A("ring").setAttribute("aria-label", "Checkliste: " + o + " von " + s + " erledigt"), A("live").hidden = !e.sections.focus, A("timer-progress").hidden = !e.sections.focus;
	for (let t of ir) {
		let n = document.querySelector(".panel [data-section=\"" + t + "\"]");
		n && (n.hidden = !e.sections[t] || !F);
	}
	!e.sections.today && e.sections.checklist && F && (document.querySelector(".panel [data-section=\"today\"]").hidden = !1), ja(), Ma(), Fa(), Ia(), Q();
}
function Fa() {
	if (V()) {
		za();
		return;
	}
	let e = k(F), t = B(), n, r, i, a = A("timer-toggle"), o = F?.focus?.minutesToday;
	if (e) {
		n = e.remaining, r = !0;
		let t = (e.durationMs || 0) / 1e3;
		i = t ? Math.min(100, (t - n) / t * 100) : 0, A("timer-mode").textContent = e.phase === "work" ? "Läuft in Study Hub" : "Pause in Study Hub", a.dataset.icon = "open", A("timer-toggle-label").textContent = "Timer in Study Hub öffnen", A("timer-reset").hidden = !0;
	} else {
		n = I.remaining, r = I.running;
		let e = t[I.mode];
		i = (e - I.remaining) / e * 100, A("timer-mode").textContent = I.running ? I.mode === "focus" ? "Fokus läuft" : "Pause läuft" : I.mode === "focus" ? I.remaining < e ? "Fokus pausiert" : o ? o + " Min heute" : "Bereit für " + Math.round(e / 60) + " Min" : "Pause, " + Math.round(e / 60) + " Min", a.dataset.icon = I.running ? "pause" : "play", A("timer-toggle-label").textContent = I.running ? "Timer pausieren" : I.remaining < e ? "Fortsetzen" : "Fokus starten", A("timer-reset").hidden = !I.running && I.remaining === e && I.mode === "focus";
	}
	a.title = A("timer-toggle-label").textContent + " (F)", A("focus-task").textContent = e?.task || F?.focus?.task || "", A("timer-display").textContent = yr(n), A("live").classList.toggle("running", r), A("timer-progress").style.setProperty("--value", Math.round(i) + "%"), A("timer-progress").setAttribute("aria-valuenow", String(Math.round(i))), A("sh").style.setProperty("--progress", r ? Math.round(i) + "%" : "0%"), Na() && U.state === "compact" && Q();
}
function Ia() {
	let e = A("stamp");
	if (!F) {
		e.textContent = "Keine Daten · v3.2.1", e.classList.remove("stale");
		return;
	}
	let t = Date.parse(F.generatedAt), n = Ai(), r = gr(new Date(t)) === gr();
	e.textContent = (n ? "Veraltet · " : "Stand ") + (r ? ki(F.generatedAt) : Oi.format(new Date(t))), e.title = "Daten von " + new Date(t).toLocaleString("de-CH") + " · Widget v3.2.1", e.classList.toggle("stale", n);
}
function $(e, t = !1) {
	let n = A("status");
	n.textContent = e, n.classList.toggle("error", t), clearTimeout(ci), ci = setTimeout(() => {
		n.textContent = "", Q();
	}, 5e3), Q();
}
async function La(e = "") {
	let t = N.appUrl + (e ? "#" + e : "");
	if (M) try {
		await g(p.OpenFile, { path: t });
		return;
	} catch (e) {
		console.warn("[StudyHub] open_file failed, trying window.open", e);
	}
	window.open(t, "_blank", "noopener,noreferrer");
}
async function Ra() {
	try {
		await g(p.TriggerWidget, { payload: { id: xn } }), $("Seelen-Einstellungen: Widgets › Study Hub.");
	} catch (e) {
		console.warn("[StudyHub] could not open Seelen settings", e), $("Seelen-Einstellungen bitte selbst öffnen: Widgets › Study Hub.", !0);
	}
}
function za() {
	let e = Or(F), t = B(), n = A("timer-toggle"), r = kr(e), i = F?.focus?.minutesToday, a, o = 0;
	if (e) {
		a = e.status === "running" || e.status === "paused" ? e.remaining : 0;
		let t = (e.durationMs || 0) / 1e3;
		o = t ? Math.min(100, (t - a) / t * 100) : 100, A("timer-mode").textContent = Ar(e);
	} else a = t.focus, A("timer-mode").textContent = i ? i + " Min heute" : "Bereit für " + Math.round(t.focus / 60) + " Min";
	n.dataset.icon = r.icon, A("timer-toggle-label").textContent = r.label, n.title = r.label + " (F)", A("timer-reset").hidden = !e, A("timer-reset").title = "Timer beenden", A("focus-task").textContent = F?.focus?.task || "", A("timer-display").textContent = yr(a), A("live").classList.toggle("running", e?.status === "running"), A("timer-progress").style.setProperty("--value", Math.round(o) + "%"), A("timer-progress").setAttribute("aria-valuenow", String(Math.round(o))), A("sh").style.setProperty("--progress", e?.status === "running" ? Math.round(o) + "%" : "0%"), Na() && U.state === "compact" && Q();
}
function Ba() {
	z(zr, {
		mode: I.mode,
		remaining: I.remaining,
		running: I.running,
		endsAt: I.endsAt
	});
}
function Va() {
	if (I.running && Number.isFinite(I.endsAt)) {
		if (I.remaining = Math.max(0, Math.ceil((I.endsAt - Date.now()) / 1e3)), I.remaining === 0) {
			let e = I.mode, t = e === "focus" ? "break" : "focus";
			I = {
				mode: t,
				remaining: B()[t],
				full: B()[t],
				running: !1,
				endsAt: null
			}, Ba(), Fa();
			let n = e === "focus" ? "Runde geschafft. Zeit für eine Pause." : "Pause vorbei. Bereit für die nächste Runde.";
			H().autoPeek ? Bi(n) : $(n);
		}
		Ba();
	}
	let e = F?.focus;
	e?.status === "running" && e.endsAt && e.endsAt <= Date.now() && di !== e.endsAt && (di = e.endsAt, H().autoPeek && Bi(e.phase === "work" ? "Die Runde in Study Hub ist vorbei." : "Die Pause in Study Hub ist vorbei.")), Fa(), I.running || k(F) || V() || Ua();
}
function Ha() {
	ai ||= setInterval(Va, 1e3);
}
function Ua() {
	clearInterval(ai), ai = null;
}
function Wa() {
	V() ? (Di(kr(Or(F)).action), Ha()) : k(F) ? La("/focus") : (I.running ? (I.remaining = Math.max(0, Math.ceil((I.endsAt - Date.now()) / 1e3)), I.running = !1, I.endsAt = null) : (I.remaining <= 0 && (I.remaining = B()[I.mode]), I.running = !0, I.endsAt = Date.now() + I.remaining * 1e3, Ha()), Ba(), Fa());
}
function Ga() {
	if (V()) {
		Di("stop");
		return;
	}
	let e = B();
	I = {
		mode: "focus",
		remaining: e.focus,
		full: e.focus,
		running: !1,
		endsAt: null
	}, Ba(), Fa(), Q();
}
function Ka(e, t) {
	try {
		return vi(e, t), qa(), !0;
	} catch (e) {
		return Bi(e instanceof SyntaxError ? mr : e.message, !0), !1;
	}
}
function qa() {
	A("paste-box").hidden || (A("paste-box").hidden = !0, A("paste").focus({ preventScroll: !0 }), Q());
}
document.addEventListener("paste", (e) => {
	let t = e.clipboardData?.getData("text/plain");
	t && (e.preventDefault(), Ka(t, "paste"));
}), A("paste").addEventListener("click", async () => {
	try {
		let e = await navigator.clipboard.readText();
		if (e && Ka(e, "clipboard")) return;
	} catch {}
	let e = A("paste-box");
	e.hidden = !1, e.value = "", e.focus(), Q();
}), A("paste-box").addEventListener("blur", () => {
	setTimeout(() => {
		document.activeElement !== A("paste-box") && (A("paste-box").hidden = !0, Q());
	}, 0);
}), A("file-label").addEventListener("click", () => {
	ui = !0;
}), A("snapshot-file").addEventListener("change", async (e) => {
	ui = !1;
	let t = e.target.files?.[0];
	t && Ka(await t.text(), "file"), e.target.value = "";
}), A("file-label").addEventListener("keydown", (e) => {
	(e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.stopPropagation(), ui = !0, A("snapshot-file").click());
}), A("sync-apply").addEventListener("click", () => {
	let e = Sr(F, L);
	e.length && (La(Cr(e)), $("Study Hub übernimmt die Häkchen. Danach dort «Daten kopieren» und hier Strg+V."));
}), A("open-app").addEventListener("click", () => La()), A("timer-toggle").addEventListener("click", Wa), A("timer-reset").addEventListener("click", Ga), A("link-state").addEventListener("click", () => {
	P.state === "error" || P.state === "offline" ? bi() : Ti(!P.sheet);
}), A("bridge-close").addEventListener("click", () => Ti(!1)), A("pin").addEventListener("click", $i), A("dock").addEventListener("click", () => K("dock")), A("move-screen").addEventListener("click", ra), A("seelen-settings").addEventListener("click", Ra);
function Ja() {
	clearInterval(oi), oi = setInterval(() => {
		let e = pi();
		M && e && e.generatedAt !== F?.generatedAt && (F = e, gi()), U.state === "preview" && U.source === "hover" && !q() && K("hover-close"), Pa(), k(F) && Ha();
	}, H().refreshMinutes * 6e4);
}
function Ya() {
	if (!F || !H().autoPeek) return;
	let e = br(F);
	if (!e.length) return;
	let t = gr();
	if (R(Vr, null) === t) return;
	z(Vr, t);
	let n = e.filter((e) => (O(e) ?? 0) < 0).length;
	Bi(n ? n + " überfällig, " + (e.length - n) + " heute fällig." : e.length + " heute fällig.");
}
var Xa = {
	mini: "preview",
	full: "expanded",
	hidden: "docked"
}, Za = [
	"docked",
	"compact",
	"preview",
	"expanded"
];
M || window.addEventListener("message", (e) => {
	if (e.origin !== window.location.origin) return;
	let t = e.data;
	if (t?.type === "studyhub:snapshot") try {
		F = hr(t.snapshot), _i(), zn.includes(t.edge) && (ea = t.edge), t.look && typeof t.look == "object" && ([
			"soft",
			"strong",
			"none"
		].includes(t.look.shadow) && (N.shadow = t.look.shadow), typeof t.look.hoverPeek == "boolean" && (N.hoverPeek = t.look.hoverPeek), Number.isFinite(t.look.collapseMs) && t.look.collapseMs >= 0 && (N.collapseMs = t.look.collapseMs), Ni());
		let e = Xa[t.state] || t.state || (typeof t.expanded == "boolean" ? t.expanded ? "expanded" : "compact" : null);
		Za.includes(e) && e !== U.state && (U = {
			...U,
			state: e,
			source: e === "compact" || e === "docked" ? null : "user"
		}, Li(), Pi = Date.now(), zi()), Pa(), Ja(), U.state === "compact" && Gi(), k(F) && Ha();
	} catch (e) {
		$(e.message, !0);
	}
}), window.addEventListener("beforeunload", () => {
	clearInterval(oi), clearInterval(si), clearTimeout(P.retry), P.channel?.destroy(), Ua(), Li();
});
var Qa = {
	3: 3e3,
	5: 5e3,
	10: 1e4,
	30: 3e4,
	never: 0
};
function $a(e) {
	try {
		let t = new URL(String(e["app-url"] || Lr));
		N.appUrl = ["https:", "http:"].includes(t.protocol) ? t.href.replace(/\/$/, "") : Lr;
	} catch {
		N.appUrl = Lr;
	}
	let t = (e, t, n) => t.includes(e) ? e : n, n = Number(e["edge-offset"]), r = Number(e["edge-gap"]), i = JSON.stringify([
		N.edge,
		N.offset,
		N.gap,
		N.monitorMode
	]);
	N.edge = t(e.position, zn, "top"), N.offset = Number.isFinite(n) ? Math.min(100, Math.max(0, n)) / 100 : .5, N.gap = Number.isFinite(r) ? r : 12, N.monitorMode = t(e.monitor, ["last", "primary"], "last"), N.collapseMs = Qa[String(e["collapse-after"])] ?? 3e3, N.hoverPeek = e["hover-preview"] !== !1, N.stayWhileTimer = e["stay-while-timer"] !== !1, N.layer = t(e.layer, [
		"auto",
		"top",
		"desktop"
	], e["always-on-top"] === !0 ? "top" : "auto"), N.dockOnMaximized = e["dock-on-maximized"] === !0, N.shadow = t(e.shadow, [
		"soft",
		"strong",
		"none"
	], "soft"), N.motion = t(e.motion, [
		"system",
		"full",
		"reduced"
	], "system");
	let a = JSON.stringify([N.liveLink, N.appUrl]);
	N.liveLink = e["live-link"] !== !1, Ni(), li && a !== JSON.stringify([N.liveLink, N.appUrl]) && bi(), xa(), U.state === "compact" && Gi(), i !== JSON.stringify([
		N.edge,
		N.offset,
		N.gap,
		N.monitorMode
	]) && li && (Z = null, Q());
}
async function eo() {
	if (M) try {
		let e = (e) => $a(e.getCurrentWidgetConfig?.() || {});
		e(await Et.getAsync()), await Et.onChange(e);
	} catch (e) {
		console.warn("[StudyHub] settings unavailable, using defaults", e);
	}
}
async function to() {
	try {
		J = (await An.getAsync()).all(), await An.onChange((e) => {
			J = e.all(), Z = null, Sa(), U.state !== "compact" && U.state !== "docked" && K("outside"), Q();
		});
	} catch (e) {
		console.warn("[StudyHub] monitors unavailable", e), J = [];
	}
}
function no() {
	try {
		_(m.StatePerformanceModeChanged, ({ payload: e }) => {
			fi = e === "Extreme", Ni();
		});
	} catch (e) {
		console.warn("[StudyHub] performance events unavailable", e);
	}
}
function ro() {
	j.window.onMoved(() => {
		X.active && (clearTimeout(X.settle), X.settle = setTimeout(oa, 350));
	}).catch((e) => console.warn("[StudyHub] move events unavailable", e));
	let e = 0;
	j.window.onScaleChanged(() => {
		clearTimeout(e), e = setTimeout(() => {
			Z = null, Q();
		}, 80);
	}).catch((e) => console.warn("[StudyHub] scale events unavailable", e));
}
async function io() {
	if (F = pi(), I = mi(), I.full = B()[I.mode], L = hi(), gi(), zi(), Pa(), (I.running || k(F)) && Ha(), Ja(), !M) document.documentElement.classList.add("preview"), new URLSearchParams(window.location.search).has("link") && (N.appUrl = window.location.origin, bi());
	else try {
		await eo(), await to(), await j.init({ saveAndRestoreLastRect: !1 }), li = !0, Z = null, sa = null, Q(), Ca(), Ta(), no(), ro(), xa(), bi(), si = setInterval(Ci, 3e4), window.addEventListener("online", () => {
			Pr(P.state) && !P.sheet && bi();
		}), j.onTrigger(() => {
			K("hotkey"), U.state === "expanded" && Zi();
		}), await j.ready(), console.info("[StudyHub] widget ready", Ir), Gi(), Ya();
	} catch (e) {
		console.error("[StudyHub] widget start failed", e), Bi("Widget konnte nicht starten: " + (e?.message || e), !0);
	}
}
io();
