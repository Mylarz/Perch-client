-- Add in OBS Tools > Scripts. Only write aggregate status to the selected local directory.
local obs = obslua
local folder = ""
local function write_status(id, value)
    if folder == "" then return end
    local file = io.open(folder .. "/" .. id .. ".txt", "w")
    if file then
        file:write(value)
        file:close()
    end
end
local function refresh()
    local recording = obs.obs_frontend_recording_active()
    local streaming = obs.obs_frontend_streaming_active()
    write_status(210, recording and "REC" or "")
    write_status(211, streaming and "LIVE" or "")
    write_status(212, "OBS  " .. (recording and "Recording" or "Idle") .. (streaming and " / Live" or " / Offline"))
end
function script_description()
    return "Perch status. Choose the active Minecraft instance's config/perch-feeds directory."
end
function script_properties()
    local props = obs.obs_properties_create()
    obs.obs_properties_add_path(props, "folder", "Perch feeds", obs.OBS_PATH_DIRECTORY, "", nil)
    return props
end
function script_update(settings)
    folder = obs.obs_data_get_string(settings, "folder")
end
function script_load(settings)
    script_update(settings)
    obs.timer_add(refresh, 2000)
end
function script_unload()
    obs.timer_remove(refresh)
    for id = 210, 212 do write_status(id, "") end
end
