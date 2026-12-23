-- Builds one Repo Rally session in REAPER from SONG (written by make.py), saves the .rpp,
-- renders every track and bus as a stem, and leaves a "done" file for make.py.
local r = reaper
local log = io.open(SONG.work .. '/log.txt', 'w')
local function say(...) log:write(string.format(...), '\n'); log:flush() end

local function num(tr, fx, p)
  local _, s = r.TrackFX_GetFormattedParamValue(tr, fx, p, '')
  return s:find('inf') and -200 or tonumber(s:match('[-+]?%d+%.?%d*'))
end
-- Set a parameter by the number REAPER displays for it (Hz, dB, ms...).
local function set(tr, fx, p, target)
  local lo, hi = 0, 1
  for _ = 1, 26 do
    local m = (lo + hi) / 2
    r.TrackFX_SetParamNormalized(tr, fx, p, m)
    if (num(tr, fx, p) or 0) < target then lo = m else hi = m end
  end
  local got = num(tr, fx, p)
  if math.abs(got - target) > math.max(.12, math.abs(target) * .03) then say('WARN param %d wanted %g got %g', p, target, got) end
end
local function add(tr, name)
  local i = r.TrackFX_AddByName(tr, name, false, -1)
  if i < 0 then say('WARN missing fx %s', name) end
  return i
end
local function param(tr, fx, name)
  for p = 0, r.TrackFX_GetNumParams(tr, fx) - 1 do
    local _, n = r.TrackFX_GetParamName(tr, fx, p, '')
    if n:find(name, 1, true) then return p end
  end
  say('WARN no param %s', name)
end
local function pass(tr, kind, hz)
  local fx = add(tr, 'ReaEQ (Cockos)')
  local high = kind == 'highpass'
  local b = high and 4 or 3
  r.TrackFX_SetNamedConfigParm(tr, fx, 'BANDTYPE' .. b, high and '4' or '3')
  r.TrackFX_SetNamedConfigParm(tr, fx, 'BANDENABLED' .. b, '1')
  local p = param(tr, fx, high and 'Freq-High Pass' or 'Freq-Low Pass')
  if p then set(tr, fx, p, hz) end
end
local FX = {
  comp = function(tr, thr, ratio)
    local f = add(tr, 'ReaComp (Cockos)')
    set(tr, f, 0, thr); set(tr, f, 1, ratio); set(tr, f, 2, 9); set(tr, f, 3, 120)
  end,
  limit = function(tr, ceil)
    local f = add(tr, 'ReaLimit (Cockos)')
    set(tr, f, 0, ceil); set(tr, f, 1, ceil);
  end,
  sat = function(tr, amt) r.TrackFX_SetParam(tr, add(tr, 'JS: loser/Saturation'), 0, amt) end,
  drive = function(tr, gain, hard)
    local f = add(tr, 'JS: guitar/distortion')
    r.TrackFX_SetParam(tr, f, 0, gain); r.TrackFX_SetParam(tr, f, 1, hard)
    r.TrackFX_SetParam(tr, f, 2, -10); r.TrackFX_SetParam(tr, f, 3, 2)
  end,
  amp = function(tr, model, pre)
    local f = add(tr, 'JS: guitar/amp-model')
    r.TrackFX_SetParam(tr, f, 0, model); r.TrackFX_SetParam(tr, f, 1, pre)
    local _, s = r.TrackFX_GetFormattedParamValue(tr, f, 0, '')
    say('amp model %s = %s', tostring(model), s)
  end,
  chorus = function(tr)
    local f = add(tr, 'JS: guitar/chorus')
    r.TrackFX_SetParam(tr, f, 1, 3); r.TrackFX_SetParam(tr, f, 4, -9); r.TrackFX_SetParam(tr, f, 5, -2)
  end,
  verb = function(tr, wet, size)
    local f = add(tr, 'ReaVerbate (Cockos)')
    r.TrackFX_SetParam(tr, f, 0, wet); r.TrackFX_SetParam(tr, f, 2, size / 100)
    set(tr, f, 7, 250); set(tr, f, 6, 8500)
  end,
  delay = function(tr, sixteenths, feedback, wet)
    local f = add(tr, 'ReaDelay (Cockos)')
    r.TrackFX_SetParam(tr, f, 0, wet); r.TrackFX_SetParam(tr, f, 4, sixteenths / 2 / 256)
    r.TrackFX_SetParam(tr, f, 5, feedback); set(tr, f, 6, 4200); set(tr, f, 7, 300)
  end,
}
FX.highpass = function(tr, hz) pass(tr, 'highpass', hz) end
FX.lowpass = function(tr, hz) pass(tr, 'lowpass', hz) end

local function sampler(tr, z)
  local f = add(tr, 'ReaSamplOmatic5000 (Cockos)')
  r.TrackFX_SetNamedConfigParm(tr, f, 'FILE0', z.file)
  r.TrackFX_SetNamedConfigParm(tr, f, 'DONE', '')
  local P = function(p, v) r.TrackFX_SetParam(tr, f, p, v) end
  P(2, z.soft)                                       -- gain at the softest velocity
  P(3, z.key / 127); P(4, z.key / 127)
  P(5, 80 / 160); P(6, 80 / 160)                     -- play the sample at its own pitch
  P(17, z.vlo / 127); P(18, z.vhi / 127)
  if z.hold then P(11, 1); P(10, z.release / 2000) end
end

r.PreventUIRefresh(1)
r.SetCurrentBPM(0, SONG.bpm, false)
r.GetSetProjectInfo(0, 'PROJECT_SRATE', 44100, true); r.GetSetProjectInfo(0, 'PROJECT_SRATE_USE', 1, true)
local n = 0
local function newTrack(name, vol, pan, depth)
  r.InsertTrackAtIndex(n, false)
  local tr = r.GetTrack(0, n); n = n + 1
  r.GetSetMediaTrackInfo_String(tr, 'P_NAME', name, true)
  r.SetMediaTrackInfo_Value(tr, 'D_VOL', vol); r.SetMediaTrackInfo_Value(tr, 'D_PAN', pan)
  r.SetMediaTrackInfo_Value(tr, 'I_FOLDERDEPTH', depth)
  return tr
end
local function chain(tr, list)
  for _, f in ipairs(list) do FX[f[1]](tr, table.unpack(f, 2)) end
end
for _, bus in ipairs(SONG.buses) do
  chain(newTrack(bus.name, 1, 0, 1), bus.fx)
  for ti, t in ipairs(bus.tracks) do
    local tr = newTrack(t.name, t.vol, t.pan, ti == #bus.tracks and -1 or 0)
    for _, z in ipairs(t.zones) do sampler(tr, z) end
    chain(tr, t.fx)
    local item = r.CreateNewMIDIItemInProj(tr, 0, SONG.beats * 60 / SONG.bpm, false)
    local take = r.GetActiveTake(item)
    for _, q in ipairs(t.notes) do
      r.MIDI_InsertNote(take, false, false, r.MIDI_GetPPQPosFromProjQN(take, q[1]), r.MIDI_GetPPQPosFromProjQN(take, q[1] + q[3]), 0, q[2], q[4], true)
    end
    r.MIDI_Sort(take)
    say('track %s: %d notes, %d fx', t.name, #t.notes, r.TrackFX_GetCount(tr))
  end
end
for _, m in ipairs(SONG.regions or {}) do r.AddProjectMarker(0, true, m[2], m[3], m[1], -1) end
r.PreventUIRefresh(-1)
r.SetTrackSelected(r.GetMasterTrack(0), false)
for i = 0, r.CountTracks(0) - 1 do r.SetTrackSelected(r.GetTrack(0, i), true) end
local I = function(k, v) r.GetSetProjectInfo(0, k, v, true) end
local S = function(k, v) r.GetSetProjectInfo_String(0, k, v, true) end
I('RENDER_SETTINGS', 3); I('RENDER_BOUNDSFLAG', 0)   -- stems of the selected tracks, custom range
I('RENDER_STARTPOS', SONG.from); I('RENDER_ENDPOS', SONG.to)
I('RENDER_SRATE', 44100); I('RENDER_CHANNELS', 2); I('RENDER_TAILFLAG', 0); I('RENDER_ADDTOPROJ', 0)
S('RENDER_FILE', SONG.work); S('RENDER_PATTERN', '$track'); S('RENDER_FORMAT', 'ZXZhdxgAAQ==')
r.Main_SaveProjectEx(0, SONG.rpp, 0)
say('saved'); 
r.Main_OnCommand(42230, 0)                           -- render, closing the dialog when finished
say('rendered'); log:close()
local d = io.open(SONG.work .. '/done', 'w'); d:write('ok'); d:close()
