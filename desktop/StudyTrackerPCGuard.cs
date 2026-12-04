using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Globalization;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("StudyTracker PC Guard")]
[assembly: AssemblyDescription("Windows Distraction Scanner & Strict Blocker for StudyTracker")]
[assembly: AssemblyVersion("1.0.0.0")]

namespace StudyTrackerPCGuard
{
    internal static class Win32
    {
        public const int SW_MINIMIZE = 6;

        [StructLayout(LayoutKind.Sequential)]
        public struct LASTINPUTINFO
        {
            public uint cbSize;
            public uint dwTime;
        }

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        public static int GetIdleSeconds()
        {
            LASTINPUTINFO lii = new LASTINPUTINFO();
            lii.cbSize = (uint)Marshal.SizeOf(typeof(LASTINPUTINFO));
            if (!GetLastInputInfo(ref lii)) return 0;
            uint elapsedTicks = (uint)Environment.TickCount - lii.dwTime;
            return (int)(elapsedTicks / 1000U);
        }

        public static string GetWindowTitleText(IntPtr hWnd)
        {
            if (hWnd == IntPtr.Zero) return "";
            StringBuilder sb = new StringBuilder(512);
            GetWindowText(hWnd, sb, sb.Capacity);
            return sb.ToString().Trim();
        }
    }

    internal class AppUsageEntry
    {
        public string Id;
        public string Name;
        public int DailySeconds;
        public int TimerSeconds;
        public string Category; // "distracting" | "study" | "neutral"
        public string Kind;     // "Game" | "Movie/Media" | "Site" | "Study App" | "App"
    }

    internal class PersistedState
    {
        public string DateKey;
        public string AccessToken;
        public string RefreshToken;
        public long TokenExpiresAtMs;
        public string UserId;
        public string UserEmail;
        public bool IsPro;
        public bool StrictShieldEnabled;
        public string SyncScope; // "all_day" | "during_study"
        public int DailyGoalMinutes;
        public Dictionary<string, string> Overrides;
        public Dictionary<string, AppUsageEntry> Apps;

        public PersistedState()
        {
            DateKey = DateTime.Now.ToString("yyyy-MM-dd");
            StrictShieldEnabled = false;
            SyncScope = "all_day";
            DailyGoalMinutes = 120;
            Overrides = new Dictionary<string, string>();
            Apps = new Dictionary<string, AppUsageEntry>();
        }
    }

    internal static class ActivityClassifier
    {
        private static readonly string[] IgnoredProcesses = new string[]
        {
            "studytracker-pc-guard", "idle", "system", "lockapp", "searchhost",
            "searchapp", "shellexperiencehost", "startmenuexperiencehost",
            "textinputhost", "applicationframehost", "dwm"
        };

        private static readonly string[] BrowserProcesses = new string[]
        {
            "chrome", "msedge", "firefox", "brave", "opera", "opera_gx", "vivaldi", "arc"
        };

        private static readonly string[] GameProcesses = new string[]
        {
            "steam", "steamwebhelper", "epicgameslauncher", "riotclientservices",
            "riotclientux", "valorant", "valorant-win64-shipping", "leagueclient",
            "league of legends", "cs2", "csgo", "fortniteclient-win64-shipping",
            "minecraft", "robloxplayerbeta", "robloxstudio", "genshinimpact",
            "starrail", "zenlesszonezero", "gta5", "gtavlauncher", "playgtav",
            "cod", "modernwarfare", "warzone", "overwatch", "r5apex",
            "battle.net", "upc", "ubisoftconnect", "eadesktop", "origin",
            "rocketleague", "dota2", "eldenring", "cyberpunk2077", "fc24", "fc25",
            "fifa23", "pubg", "tslgame", "palworld", "among us", "terraria",
            "stardew valley", "holocure", "gog galaxy"
        };

        private static readonly string[] MediaProcesses = new string[]
        {
            "vlc", "potplayermini64", "potplayermini", "potplayer", "mpv",
            "stremio", "plex", "plexamp", "kodi", "wmplayer", "mpc-hc64",
            "mpc-hc", "mpc-be64", "netflix", "primevideo", "disneyplus",
            "crunchyroll", "popcorntime", "spotify", "itunes", "video.ui"
        };

        private static readonly string[] StudyDesktopProcesses = new string[]
        {
            "code", "devenv", "idea64", "pycharm64", "clion64", "webstorm64",
            "rider64", "goland64", "eclipse", "netbeans64", "cursor", "windsurf",
            "notion", "obsidian", "anki", "winword", "powerpnt", "excel",
            "onenote", "acrobat", "acrord32", "foxitpdfreader", "sumatrapdf",
            "zotero", "mendeleydesktop", "texstudio", "lyx", "matlab", "rstudiodesktop"
        };

        private static readonly KeyValuePair<string, string>[] DistractingSites = new KeyValuePair<string, string>[]
        {
            new KeyValuePair<string, string>("youtube", "YouTube"),
            new KeyValuePair<string, string>("netflix", "Netflix"),
            new KeyValuePair<string, string>("tiktok", "TikTok"),
            new KeyValuePair<string, string>("instagram", "Instagram"),
            new KeyValuePair<string, string>("twitch", "Twitch"),
            new KeyValuePair<string, string>("reddit", "Reddit"),
            new KeyValuePair<string, string>("twitter", "Twitter / X"),
            new KeyValuePair<string, string>(" / x", "X (Twitter)"),
            new KeyValuePair<string, string>("crunchyroll", "Crunchyroll"),
            new KeyValuePair<string, string>("hianime", "HiAnime (Anime)"),
            new KeyValuePair<string, string>("aniwatch", "AniWatch (Anime)"),
            new KeyValuePair<string, string>("9anime", "9anime (Anime)"),
            new KeyValuePair<string, string>("disney+", "Disney+"),
            new KeyValuePair<string, string>("disneyplus", "Disney+"),
            new KeyValuePair<string, string>("prime video", "Prime Video"),
            new KeyValuePair<string, string>("hbo max", "HBO Max"),
            new KeyValuePair<string, string>("kick.com", "Kick"),
            new KeyValuePair<string, string>("facebook", "Facebook"),
            new KeyValuePair<string, string>("9gag", "9GAG"),
            new KeyValuePair<string, string>("fmovies", "Movies Site"),
            new KeyValuePair<string, string>("123movies", "Movies Site"),
            new KeyValuePair<string, string>("soap2day", "Movies Site")
        };

        private static readonly KeyValuePair<string, string>[] StudySites = new KeyValuePair<string, string>[]
        {
            new KeyValuePair<string, string>("studyingtracker", "StudyTracker"),
            new KeyValuePair<string, string>("studytracker", "StudyTracker"),
            new KeyValuePair<string, string>("notion", "Notion"),
            new KeyValuePair<string, string>("google docs", "Google Docs"),
            new KeyValuePair<string, string>("google classroom", "Google Classroom"),
            new KeyValuePair<string, string>("google scholar", "Google Scholar"),
            new KeyValuePair<string, string>("github", "GitHub"),
            new KeyValuePair<string, string>("stack overflow", "Stack Overflow"),
            new KeyValuePair<string, string>("chatgpt", "ChatGPT"),
            new KeyValuePair<string, string>("claude", "Claude AI"),
            new KeyValuePair<string, string>("gemini", "Gemini AI"),
            new KeyValuePair<string, string>("khan academy", "Khan Academy"),
            new KeyValuePair<string, string>("coursera", "Coursera"),
            new KeyValuePair<string, string>("edx", "edX"),
            new KeyValuePair<string, string>("udemy", "Udemy"),
            new KeyValuePair<string, string>("anki", "AnkiWeb"),
            new KeyValuePair<string, string>("quizlet", "Quizlet"),
            new KeyValuePair<string, string>("wikipedia", "Wikipedia"),
            new KeyValuePair<string, string>("overleaf", "Overleaf"),
            new KeyValuePair<string, string>("desmos", "Desmos"),
            new KeyValuePair<string, string>("wolfram", "WolframAlpha")
        };

        public static bool ShouldIgnore(string processName, string windowTitle)
        {
            if (string.IsNullOrEmpty(processName)) return true;
            string proc = processName.ToLowerInvariant().Trim();
            for (int i = 0; i < IgnoredProcesses.Length; i++)
            {
                if (proc == IgnoredProcesses[i]) return true;
            }
            if (proc == "explorer" && (string.IsNullOrEmpty(windowTitle) || windowTitle.ToLowerInvariant() == "program manager"))
            {
                return true;
            }
            return false;
        }

        public static AppUsageEntry Classify(
            string processName,
            string windowTitle,
            Dictionary<string, string> overrides)
        {
            string proc = (processName ?? "").Trim();
            string procLower = proc.ToLowerInvariant();
            string title = (windowTitle ?? "").Trim();
            string titleLower = title.ToLowerInvariant();

            string id;
            string friendlyName;
            string defaultCat = "neutral";
            string kind = "App";

            bool isBrowser = false;
            for (int i = 0; i < BrowserProcesses.Length; i++)
            {
                if (procLower == BrowserProcesses[i])
                {
                    isBrowser = true;
                    break;
                }
            }

            if (isBrowser)
            {
                string matchedLabel = null;
                for (int i = 0; i < DistractingSites.Length; i++)
                {
                    if (titleLower.Contains(DistractingSites[i].Key))
                    {
                        matchedLabel = DistractingSites[i].Value;
                        defaultCat = "distracting";
                        kind = "Site";
                        break;
                    }
                }

                if (matchedLabel == null)
                {
                    for (int i = 0; i < StudySites.Length; i++)
                    {
                        if (titleLower.Contains(StudySites[i].Key))
                        {
                            matchedLabel = StudySites[i].Value;
                            defaultCat = "study";
                            kind = "Study Site";
                            break;
                        }
                    }
                }

                if (matchedLabel != null)
                {
                    id = "pc:site:" + matchedLabel.ToLowerInvariant().Replace(" ", "_");
                    friendlyName = matchedLabel + " (Browser)";
                }
                else
                {
                    id = "pc:browser:" + procLower;
                    friendlyName = FormatProcessDisplayName(procLower);
                    kind = "Browser";
                }
            }
            else if (procLower == "javaw" && titleLower.Contains("minecraft"))
            {
                id = "pc:app:minecraft";
                friendlyName = "Minecraft";
                defaultCat = "distracting";
                kind = "Game";
            }
            else if (IsInArray(procLower, GameProcesses) || titleLower.Contains("counter-strike") || titleLower.Contains("league of legends") || titleLower.Contains("valorant"))
            {
                id = "pc:app:" + procLower;
                friendlyName = FormatProcessDisplayName(procLower);
                defaultCat = "distracting";
                kind = "Game";
            }
            else if (procLower == "discord")
            {
                id = "pc:app:discord";
                friendlyName = "Discord";
                defaultCat = "distracting";
                kind = "Social";
            }
            else if (IsInArray(procLower, MediaProcesses) || titleLower.Contains("netflix") || titleLower.Contains("stremio") || titleLower.Contains("vlc media player"))
            {
                id = "pc:app:" + procLower;
                friendlyName = FormatProcessDisplayName(procLower);
                defaultCat = "distracting";
                kind = "Movie/Media";
            }
            else if (IsInArray(procLower, StudyDesktopProcesses))
            {
                id = "pc:app:" + procLower;
                friendlyName = FormatProcessDisplayName(procLower);
                defaultCat = "study";
                kind = "Study App";
            }
            else
            {
                id = "pc:app:" + procLower;
                friendlyName = FormatProcessDisplayName(procLower);
                defaultCat = "neutral";
                kind = "App";
            }

            string resolvedCategory = defaultCat;
            if (overrides != null && overrides.ContainsKey(id))
            {
                string ov = overrides[id];
                if (ov == "distracting" || ov == "study" || ov == "neutral")
                {
                    resolvedCategory = ov;
                }
            }

            AppUsageEntry entry = new AppUsageEntry();
            entry.Id = id;
            entry.Name = friendlyName;
            entry.Category = resolvedCategory;
            entry.Kind = kind;
            return entry;
        }

        private static bool IsInArray(string needle, string[] haystack)
        {
            for (int i = 0; i < haystack.Length; i++)
            {
                if (needle == haystack[i] || needle.Contains(haystack[i]))
                {
                    return true;
                }
            }
            return false;
        }

        private static string FormatProcessDisplayName(string procLower)
        {
            switch (procLower)
            {
                case "chrome": return "Google Chrome";
                case "msedge": return "Microsoft Edge";
                case "firefox": return "Mozilla Firefox";
                case "brave": return "Brave Browser";
                case "opera":
                case "opera_gx": return "Opera Browser";
                case "code": return "VS Code";
                case "devenv": return "Visual Studio";
                case "winword": return "Microsoft Word";
                case "powerpnt": return "PowerPoint";
                case "excel": return "Microsoft Excel";
                case "vlc": return "VLC Media Player";
                case "potplayermini64":
                case "potplayermini":
                case "potplayer": return "PotPlayer";
                case "wmplayer": return "Windows Media Player";
                case "acrobat":
                case "acrord32": return "Adobe Acrobat";
                case "robloxplayerbeta": return "Roblox";
                case "epicgameslauncher": return "Epic Games";
                case "eadesktop": return "EA App";
                case "riotclientservices":
                case "riotclientux": return "Riot Client";
                case "valorant-win64-shipping":
                case "valorant": return "VALORANT";
                case "fortniteclient-win64-shipping": return "Fortnite";
                case "steamwebhelper":
                case "steam": return "Steam";
                case "discord": return "Discord";
                case "stremio": return "Stremio";
                case "spotify": return "Spotify";
                default:
                    if (procLower.Length == 0) return "App";
                    return char.ToUpper(procLower[0]) + procLower.Substring(1);
            }
        }
    }

    internal static class SupabaseBridge
    {
        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

        static SupabaseBridge()
        {
            Json.MaxJsonLength = 1024 * 1024 * 4;
        }

        public static string SignIn(
            string email,
            string password,
            out string accessToken,
            out string refreshToken,
            out long expiresAtMs,
            out string userId,
            out string resolvedEmail)
        {
            accessToken = "";
            refreshToken = "";
            expiresAtMs = 0;
            userId = "";
            resolvedEmail = email;

            try
            {
                string url = GeneratedConfig.SupabaseUrl.TrimEnd('/') + "/auth/v1/token?grant_type=password";
                Dictionary<string, object> payload = new Dictionary<string, object>();
                payload["email"] = email;
                payload["password"] = password;

                int status;
                string raw = HttpJsonRequest("POST", url, Json.Serialize(payload), null, null, out status);
                Dictionary<string, object> obj = Json.DeserializeObject(raw) as Dictionary<string, object>;

                if (status < 200 || status >= 300 || obj == null || !obj.ContainsKey("access_token"))
                {
                    if (obj != null && obj.ContainsKey("error_description") && obj["error_description"] != null)
                    {
                        return obj["error_description"].ToString();
                    }
                    if (obj != null && obj.ContainsKey("msg") && obj["msg"] != null)
                    {
                        return obj["msg"].ToString();
                    }
                    return "Invalid email or password.";
                }

                accessToken = SafeStr(obj, "access_token");
                refreshToken = SafeStr(obj, "refresh_token");
                long expiresIn = SafeLong(obj, "expires_in", 3600);
                expiresAtMs = UtcNowMs() + expiresIn * 1000L;

                if (obj.ContainsKey("user") && obj["user"] is Dictionary<string, object>)
                {
                    Dictionary<string, object> u = (Dictionary<string, object>)obj["user"];
                    userId = SafeStr(u, "id");
                    string uEmail = SafeStr(u, "email");
                    if (!string.IsNullOrEmpty(uEmail)) resolvedEmail = uEmail;
                }
                return null;
            }
            catch (Exception ex)
            {
                return "Network error: " + ex.Message;
            }
        }

        public static bool EnsureValidToken(PersistedState state)
        {
            if (state == null || string.IsNullOrEmpty(state.AccessToken)) return false;
            if (state.TokenExpiresAtMs > UtcNowMs() + 60000L) return true;
            if (string.IsNullOrEmpty(state.RefreshToken)) return false;

            try
            {
                string url = GeneratedConfig.SupabaseUrl.TrimEnd('/') + "/auth/v1/token?grant_type=refresh_token";
                Dictionary<string, object> payload = new Dictionary<string, object>();
                payload["refresh_token"] = state.RefreshToken;

                int status;
                string raw = HttpJsonRequest("POST", url, Json.Serialize(payload), null, null, out status);
                Dictionary<string, object> obj = Json.DeserializeObject(raw) as Dictionary<string, object>;
                if (status < 200 || status >= 300 || obj == null || !obj.ContainsKey("access_token"))
                {
                    return false;
                }

                state.AccessToken = SafeStr(obj, "access_token");
                string nextRefresh = SafeStr(obj, "refresh_token");
                if (!string.IsNullOrEmpty(nextRefresh)) state.RefreshToken = nextRefresh;
                long expiresIn = SafeLong(obj, "expires_in", 3600);
                state.TokenExpiresAtMs = UtcNowMs() + expiresIn * 1000L;
                return true;
            }
            catch
            {
                return false;
            }
        }

        public static string FetchProfileAndTimer(
            PersistedState state,
            out bool isPro,
            out bool timerActive,
            out string timerSubject,
            out int studyTodaySeconds)
        {
            isPro = state != null && state.IsPro;
            timerActive = false;
            timerSubject = "";
            studyTodaySeconds = 0;

            if (!EnsureValidToken(state) || string.IsNullOrEmpty(state.UserId))
            {
                return "Session expired — please sign in again.";
            }

            try
            {
                string encodedId = Uri.EscapeDataString(state.UserId);
                string baseUrl = GeneratedConfig.SupabaseUrl.TrimEnd('/');
                string profileUrl = baseUrl + "/rest/v1/profiles?select=daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at&user_id=eq." + encodedId;

                int status;
                string raw = HttpJsonRequest("GET", profileUrl, null, state.AccessToken, null, out status);
                if (status == 400)
                {
                    profileUrl = baseUrl + "/rest/v1/profiles?select=daily_goal_minutes,studying_subject,studying_started_at&user_id=eq." + encodedId;
                    raw = HttpJsonRequest("GET", profileUrl, null, state.AccessToken, null, out status);
                }

                if (status >= 200 && status < 300)
                {
                    Dictionary<string, object> row = ExtractFirstRow(Json.DeserializeObject(raw));
                    if (row != null)
                    {
                        int goal = (int)SafeLong(row, "daily_goal_minutes", 120);
                        if (goal > 0) state.DailyGoalMinutes = goal;

                        if (row.ContainsKey("plan") || row.ContainsKey("is_comped") || row.ContainsKey("premium_expires_at"))
                        {
                            string plan = SafeStr(row, "plan");
                            bool comped = SafeBool(row, "is_comped");
                            string expRaw = SafeStr(row, "premium_expires_at");
                            bool expActive = false;
                            if (!string.IsNullOrEmpty(expRaw))
                            {
                                DateTime expDt;
                                if (DateTime.TryParse(expRaw, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out expDt))
                                {
                                    expActive = expDt > DateTime.UtcNow;
                                }
                            }
                            isPro = (plan == "pro") || comped || expActive;
                            state.IsPro = isPro;
                        }

                        string subj = SafeStr(row, "studying_subject");
                        string startedRaw = SafeStr(row, "studying_started_at");
                        if (!string.IsNullOrEmpty(subj) && !string.IsNullOrEmpty(startedRaw))
                        {
                            DateTime startedDt;
                            if (DateTime.TryParse(startedRaw, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out startedDt))
                            {
                                TimeSpan age = DateTime.UtcNow - startedDt;
                                if (age.TotalHours >= -0.1 && age.TotalHours < 12.0)
                                {
                                    timerActive = true;
                                    timerSubject = subj;
                                }
                            }
                        }
                    }
                }

                DateTime localStart = DateTime.Today;
                string utcIso = Uri.EscapeDataString(localStart.ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ"));
                string sessUrl = baseUrl + "/rest/v1/study_sessions?select=duration&user_id=eq." + encodedId + "&created_at=gte." + utcIso;
                int sStatus;
                string sRaw = HttpJsonRequest("GET", sessUrl, null, state.AccessToken, null, out sStatus);
                if (sStatus >= 200 && sStatus < 300)
                {
                    object parsed = Json.DeserializeObject(sRaw);
                    IEnumerable list = parsed as IEnumerable;
                    if (list != null && !(parsed is string))
                    {
                        foreach (object item in list)
                        {
                            Dictionary<string, object> d = item as Dictionary<string, object>;
                            if (d != null)
                            {
                                studyTodaySeconds += (int)SafeLong(d, "duration", 0);
                            }
                        }
                    }
                }

                return null;
            }
            catch (Exception ex)
            {
                return "Sync check failed: " + ex.Message;
            }
        }

        public static string UpsertDesktopScreenTime(PersistedState state, List<AppUsageEntry> orderedEntries)
        {
            if (state == null || !state.IsPro) return null;
            if (!EnsureValidToken(state) || string.IsNullOrEmpty(state.UserId))
            {
                return "Session expired — please sign in again.";
            }

            try
            {
                bool timerOnly = state.SyncScope == "during_study";
                int totalSeconds = 0;
                int distractingSeconds = 0;
                int studySeconds = 0;
                List<Dictionary<string, object>> appsJson = new List<Dictionary<string, object>>();

                for (int i = 0; i < orderedEntries.Count; i++)
                {
                    AppUsageEntry item = orderedEntries[i];
                    int secs = timerOnly ? item.TimerSeconds : item.DailySeconds;
                    if (secs <= 0) continue;

                    totalSeconds += secs;
                    if (item.Category == "distracting") distractingSeconds += secs;
                    else if (item.Category == "study") studySeconds += secs;

                    if (appsJson.Count < 20)
                    {
                        Dictionary<string, object> row = new Dictionary<string, object>();
                        row["id"] = item.Id;
                        row["name"] = item.Name;
                        row["seconds"] = secs;
                        row["category"] = item.Category;
                        row["source"] = "desktop";
                        appsJson.Add(row);
                    }
                }

                if (totalSeconds <= 0) return null;

                Dictionary<string, object> payload = new Dictionary<string, object>();
                payload["user_id"] = state.UserId;
                payload["log_date"] = state.DateKey;
                payload["source"] = "desktop";
                payload["total_seconds"] = totalSeconds;
                payload["distracting_seconds"] = distractingSeconds;
                payload["study_seconds"] = studySeconds;
                payload["apps"] = appsJson.ToArray();
                payload["updated_at"] = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ");

                string url = GeneratedConfig.SupabaseUrl.TrimEnd('/') + "/rest/v1/screen_time_logs?on_conflict=user_id,log_date,source";
                int status;
                string raw = HttpJsonRequest(
                    "POST",
                    url,
                    Json.Serialize(payload),
                    state.AccessToken,
                    "resolution=merge-duplicates,return=minimal",
                    out status
                );

                if (status < 200 || status >= 300)
                {
                    if (raw.Contains("screen_time_logs_source_check") || raw.Contains("check constraint"))
                    {
                        return "Run the Desktop SQL migration in Supabase Dashboard first.";
                    }
                    return string.Format("Sync failed ({0})", status);
                }
                return null;
            }
            catch (Exception ex)
            {
                return "Sync error: " + ex.Message;
            }
        }

        private static string HttpJsonRequest(
            string method,
            string url,
            string jsonBody,
            string bearerToken,
            string preferHeader,
            out int statusCode)
        {
            statusCode = 0;
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(url);
            req.Method = method;
            req.Timeout = 12000;
            req.Headers["apikey"] = GeneratedConfig.SupabaseAnonKey;
            if (!string.IsNullOrEmpty(bearerToken))
            {
                req.Headers["Authorization"] = "Bearer " + bearerToken;
            }
            if (!string.IsNullOrEmpty(preferHeader))
            {
                req.Headers["Prefer"] = preferHeader;
            }

            if (jsonBody != null)
            {
                byte[] bytes = Encoding.UTF8.GetBytes(jsonBody);
                req.ContentType = "application/json";
                req.ContentLength = bytes.Length;
                using (Stream reqStream = req.GetRequestStream())
                {
                    reqStream.Write(bytes, 0, bytes.Length);
                }
            }

            try
            {
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    statusCode = (int)resp.StatusCode;
                    using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        return reader.ReadToEnd();
                    }
                }
            }
            catch (WebException wex)
            {
                HttpWebResponse errResp = wex.Response as HttpWebResponse;
                if (errResp != null)
                {
                    statusCode = (int)errResp.StatusCode;
                    using (StreamReader reader = new StreamReader(errResp.GetResponseStream(), Encoding.UTF8))
                    {
                        return reader.ReadToEnd();
                    }
                }
                throw;
            }
        }

        private static Dictionary<string, object> ExtractFirstRow(object parsed)
        {
            IEnumerable list = parsed as IEnumerable;
            if (list == null || (parsed is string)) return null;
            foreach (object item in list)
            {
                Dictionary<string, object> dict = item as Dictionary<string, object>;
                if (dict != null) return dict;
            }
            return null;
        }

        private static string SafeStr(Dictionary<string, object> dict, string key)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return "";
            return dict[key].ToString();
        }

        private static bool SafeBool(Dictionary<string, object> dict, string key)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return false;
            bool val;
            if (bool.TryParse(dict[key].ToString(), out val)) return val;
            return false;
        }

        private static long SafeLong(Dictionary<string, object> dict, string key, long fallback)
        {
            if (dict == null || !dict.ContainsKey(key) || dict[key] == null) return fallback;
            long val;
            if (long.TryParse(dict[key].ToString(), out val)) return val;
            return fallback;
        }

        private static long UtcNowMs()
        {
            return (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
        }
    }

    public class MainForm : Form
    {
        private static readonly string AppDataDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
            "StudyTrackerPCGuard"
        );
        private static readonly string StatePath = Path.Combine(AppDataDir, "state.json");
        private static readonly string RunRegKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private static readonly string RunAppName = "StudyTrackerPCGuard";

        private readonly JavaScriptSerializer _json = new JavaScriptSerializer();
        private PersistedState _state;
        private bool _timerActive;
        private string _timerSubject = "";
        private int _studyTodaySeconds;
        private int _riskScore;
        private string _riskLabel = "Safe";
        private Color _riskColor = Color.FromArgb(16, 185, 129);
        private DateTime _lastSyncTime = DateTime.MinValue;
        private DateTime _lastCloudPollTime = DateTime.MinValue;
        private string _lastSyncError = "";
        private bool _isSyncing;
        private bool _allowRealClose;
        private bool _shownTrayTip;

        private readonly Dictionary<string, DateTime> _alertCooldowns = new Dictionary<string, DateTime>();
        private readonly Dictionary<long, DateTime> _minimizeCooldowns = new Dictionary<long, DateTime>();

        // UI Controls
        private Label _lblRiskBadge;
        private Panel _bannerPanel;
        private Label _lblBanner;
        private Button _btnUpgrade;
        private Panel _gaugePanel;
        private Label _lblRiskScore;
        private Label _lblDistractToday;
        private Label _lblDistractTimer;
        private Label _lblStudyToday;
        private Button _btnModeAllDay;
        private Button _btnModeTimerOnly;
        private Button _btnStrictShield;
        private Button _btnSyncNow;
        private ListView _listApps;
        private Panel _authPanel;
        private TextBox _txtEmail;
        private TextBox _txtPassword;
        private Button _btnSignIn;
        private Panel _signedInPanel;
        private Label _lblAccountEmail;
        private Label _lblSyncStatus;
        private Button _btnSignOut;
        private Label _lblError;
        private CheckBox _chkAutoStart;
        private Button _btnOpenDashboard;
        private NotifyIcon _trayIcon;
        private ToolStripMenuItem _trayStrictItem;
        private System.Windows.Forms.Timer _tickTimer;

        public MainForm()
        {
            _state = LoadState();
            InitializeUi();
            UpdateUiFromState();

            if (!string.IsNullOrEmpty(_state.AccessToken))
            {
                TriggerBackgroundCloudSync(true);
            }
        }

        private void InitializeUi()
        {
            Text = "StudyTracker PC Guard";
            Size = new Size(520, 690);
            MinimumSize = new Size(470, 620);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(9, 9, 11);
            ForeColor = Color.FromArgb(244, 244, 245);
            Font = new Font("Segoe UI", 9F, FontStyle.Regular);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;

            try
            {
                Icon exeIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (exeIcon != null) Icon = exeIcon;
            }
            catch { }

            // Header
            Label lblTitle = new Label();
            lblTitle.Text = "StudyTracker PC Guard";
            lblTitle.Font = new Font("Segoe UI", 13F, FontStyle.Bold);
            lblTitle.Location = new Point(16, 14);
            lblTitle.AutoSize = true;
            Controls.Add(lblTitle);

            Label lblSub = new Label();
            lblSub.Text = "Scans games, movies, apps & browsers live";
            lblSub.Font = new Font("Segoe UI", 8.5F);
            lblSub.ForeColor = Color.FromArgb(161, 161, 170);
            lblSub.Location = new Point(17, 40);
            lblSub.AutoSize = true;
            Controls.Add(lblSub);

            _lblRiskBadge = new Label();
            _lblRiskBadge.Text = "Safe";
            _lblRiskBadge.Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
            _lblRiskBadge.TextAlign = ContentAlignment.MiddleCenter;
            _lblRiskBadge.Size = new Size(118, 24);
            _lblRiskBadge.Location = new Point(370, 20);
            _lblRiskBadge.BackColor = Color.FromArgb(24, 52, 42);
            _lblRiskBadge.ForeColor = Color.FromArgb(110, 231, 183);
            Controls.Add(_lblRiskBadge);

            // Status / Pro Banner
            _bannerPanel = new Panel();
            _bannerPanel.Location = new Point(16, 68);
            _bannerPanel.Size = new Size(472, 42);
            _bannerPanel.BackColor = Color.FromArgb(24, 24, 28);
            Controls.Add(_bannerPanel);

            _lblBanner = new Label();
            _lblBanner.Location = new Point(10, 6);
            _lblBanner.Size = new Size(320, 30);
            _lblBanner.Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
            _lblBanner.TextAlign = ContentAlignment.MiddleLeft;
            _bannerPanel.Controls.Add(_lblBanner);

            _btnUpgrade = new Button();
            _btnUpgrade.Text = "Unlock Pro ↗";
            _btnUpgrade.Size = new Size(122, 26);
            _btnUpgrade.Location = new Point(340, 8);
            _btnUpgrade.FlatStyle = FlatStyle.Flat;
            _btnUpgrade.BackColor = Color.White;
            _btnUpgrade.ForeColor = Color.Black;
            _btnUpgrade.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _btnUpgrade.Visible = false;
            _btnUpgrade.Click += delegate { OpenPricingPage(); };
            _bannerPanel.Controls.Add(_btnUpgrade);

            // Risk Card
            Panel riskCard = new Panel();
            riskCard.Location = new Point(16, 118);
            riskCard.Size = new Size(472, 134);
            riskCard.BackColor = Color.FromArgb(17, 17, 19);
            Controls.Add(riskCard);

            Label lblMeterTitle = new Label();
            lblMeterTitle.Text = "DISTRACTION RISK METER";
            lblMeterTitle.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);
            lblMeterTitle.ForeColor = Color.FromArgb(161, 161, 170);
            lblMeterTitle.Location = new Point(12, 10);
            lblMeterTitle.AutoSize = true;
            riskCard.Controls.Add(lblMeterTitle);

            _lblRiskScore = new Label();
            _lblRiskScore.Text = "0 / 100";
            _lblRiskScore.Font = new Font("Consolas", 11F, FontStyle.Bold);
            _lblRiskScore.ForeColor = Color.FromArgb(16, 185, 129);
            _lblRiskScore.Location = new Point(365, 8);
            _lblRiskScore.Size = new Size(94, 22);
            _lblRiskScore.TextAlign = ContentAlignment.MiddleRight;
            riskCard.Controls.Add(_lblRiskScore);

            _gaugePanel = new Panel();
            _gaugePanel.Location = new Point(12, 34);
            _gaugePanel.Size = new Size(448, 18);
            _gaugePanel.Paint += GaugePanel_Paint;
            riskCard.Controls.Add(_gaugePanel);

            // 3 Metric Boxes
            _lblDistractToday = AddMetricBox(riskCard, 12, "Distracting Today");
            _lblDistractTimer = AddMetricBox(riskCard, 164, "During Timer");
            _lblStudyToday = AddMetricBox(riskCard, 316, "Studied Today");

            // Controls Row (Mode + Strict Shield + Sync)
            Panel ctrlPanel = new Panel();
            ctrlPanel.Location = new Point(16, 260);
            ctrlPanel.Size = new Size(472, 42);
            ctrlPanel.BackColor = Color.FromArgb(17, 17, 19);
            Controls.Add(ctrlPanel);

            _btnModeAllDay = new Button();
            _btnModeAllDay.Text = "All Day";
            _btnModeAllDay.Size = new Size(76, 28);
            _btnModeAllDay.Location = new Point(8, 7);
            _btnModeAllDay.FlatStyle = FlatStyle.Flat;
            _btnModeAllDay.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _btnModeAllDay.Click += delegate { SetSyncScope("all_day"); };
            ctrlPanel.Controls.Add(_btnModeAllDay);

            _btnModeTimerOnly = new Button();
            _btnModeTimerOnly.Text = "Timer Only";
            _btnModeTimerOnly.Size = new Size(84, 28);
            _btnModeTimerOnly.Location = new Point(88, 7);
            _btnModeTimerOnly.FlatStyle = FlatStyle.Flat;
            _btnModeTimerOnly.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _btnModeTimerOnly.Click += delegate { SetSyncScope("during_study"); };
            ctrlPanel.Controls.Add(_btnModeTimerOnly);

            _btnStrictShield = new Button();
            _btnStrictShield.Text = "Strict Shield: OFF";
            _btnStrictShield.Size = new Size(162, 28);
            _btnStrictShield.Location = new Point(214, 7);
            _btnStrictShield.FlatStyle = FlatStyle.Flat;
            _btnStrictShield.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _btnStrictShield.Click += delegate { ToggleStrictShield(); };
            ctrlPanel.Controls.Add(_btnStrictShield);

            _btnSyncNow = new Button();
            _btnSyncNow.Text = "Sync";
            _btnSyncNow.Size = new Size(80, 28);
            _btnSyncNow.Location = new Point(382, 7);
            _btnSyncNow.FlatStyle = FlatStyle.Flat;
            _btnSyncNow.BackColor = Color.FromArgb(39, 39, 46);
            _btnSyncNow.ForeColor = Color.White;
            _btnSyncNow.Font = new Font("Segoe UI", 8F, FontStyle.Bold);
            _btnSyncNow.Click += delegate { TriggerBackgroundCloudSync(true); };
            ctrlPanel.Controls.Add(_btnSyncNow);

            // List Header
            Label lblListHeader = new Label();
            lblListHeader.Text = "Detected Apps, Games, Movies & Sites (double-click to reclassify)";
            lblListHeader.Font = new Font("Segoe UI", 8F);
            lblListHeader.ForeColor = Color.FromArgb(161, 161, 170);
            lblListHeader.Location = new Point(16, 308);
            lblListHeader.AutoSize = true;
            Controls.Add(lblListHeader);

            _listApps = new ListView();
            _listApps.Location = new Point(16, 328);
            _listApps.Size = new Size(472, 164);
            _listApps.View = View.Details;
            _listApps.FullRowSelect = true;
            _listApps.GridLines = false;
            _listApps.HeaderStyle = ColumnHeaderStyle.Nonclickable;
            _listApps.BackColor = Color.FromArgb(17, 17, 19);
            _listApps.ForeColor = Color.FromArgb(244, 244, 245);
            _listApps.BorderStyle = BorderStyle.FixedSingle;
            _listApps.Columns.Add("Activity", 190);
            _listApps.Columns.Add("Today", 72);
            _listApps.Columns.Add("In Timer", 72);
            _listApps.Columns.Add("Status", 114);
            _listApps.DoubleClick += ListApps_DoubleClick;
            Controls.Add(_listApps);

            // Auth Panel (Signed Out)
            _authPanel = new Panel();
            _authPanel.Location = new Point(16, 500);
            _authPanel.Size = new Size(472, 92);
            _authPanel.BackColor = Color.FromArgb(17, 17, 19);
            Controls.Add(_authPanel);

            Label lblAuthHead = new Label();
            lblAuthHead.Text = "Sign in with your StudyTracker Pro account";
            lblAuthHead.Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
            lblAuthHead.Location = new Point(10, 8);
            lblAuthHead.AutoSize = true;
            _authPanel.Controls.Add(lblAuthHead);

            _txtEmail = new TextBox();
            _txtEmail.Location = new Point(10, 32);
            _txtEmail.Size = new Size(165, 24);
            _txtEmail.BackColor = Color.FromArgb(9, 9, 11);
            _txtEmail.ForeColor = Color.White;
            _txtEmail.BorderStyle = BorderStyle.FixedSingle;
            _txtEmail.Text = _state.UserEmail ?? "";
            _authPanel.Controls.Add(_txtEmail);

            _txtPassword = new TextBox();
            _txtPassword.Location = new Point(182, 32);
            _txtPassword.Size = new Size(148, 24);
            _txtPassword.BackColor = Color.FromArgb(9, 9, 11);
            _txtPassword.ForeColor = Color.White;
            _txtPassword.BorderStyle = BorderStyle.FixedSingle;
            _txtPassword.UseSystemPasswordChar = true;
            _authPanel.Controls.Add(_txtPassword);

            _btnSignIn = new Button();
            _btnSignIn.Text = "Connect";
            _btnSignIn.Location = new Point(338, 31);
            _btnSignIn.Size = new Size(122, 26);
            _btnSignIn.FlatStyle = FlatStyle.Flat;
            _btnSignIn.BackColor = Color.White;
            _btnSignIn.ForeColor = Color.Black;
            _btnSignIn.Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
            _btnSignIn.Click += delegate { DoSignIn(); };
            _authPanel.Controls.Add(_btnSignIn);

            Label lblHintCreds = new Label();
            lblHintCreds.Text = "Email & Password — Pro subscription required for PC Guard & Dashboard sync.";
            lblHintCreds.Font = new Font("Segoe UI", 7.5F);
            lblHintCreds.ForeColor = Color.FromArgb(130, 130, 140);
            lblHintCreds.Location = new Point(10, 64);
            lblHintCreds.AutoSize = true;
            _authPanel.Controls.Add(lblHintCreds);

            // Signed In Panel
            _signedInPanel = new Panel();
            _signedInPanel.Location = new Point(16, 500);
            _signedInPanel.Size = new Size(472, 62);
            _signedInPanel.BackColor = Color.FromArgb(17, 17, 19);
            Controls.Add(_signedInPanel);

            _lblAccountEmail = new Label();
            _lblAccountEmail.Location = new Point(12, 10);
            _lblAccountEmail.Size = new Size(340, 20);
            _lblAccountEmail.Font = new Font("Segoe UI", 9F, FontStyle.Bold);
            _signedInPanel.Controls.Add(_lblAccountEmail);

            _lblSyncStatus = new Label();
            _lblSyncStatus.Location = new Point(12, 32);
            _lblSyncStatus.Size = new Size(340, 18);
            _lblSyncStatus.Font = new Font("Segoe UI", 8F);
            _lblSyncStatus.ForeColor = Color.FromArgb(161, 161, 170);
            _signedInPanel.Controls.Add(_lblSyncStatus);

            _btnSignOut = new Button();
            _btnSignOut.Text = "Sign Out";
            _btnSignOut.Location = new Point(372, 16);
            _btnSignOut.Size = new Size(88, 28);
            _btnSignOut.FlatStyle = FlatStyle.Flat;
            _btnSignOut.BackColor = Color.FromArgb(24, 24, 28);
            _btnSignOut.ForeColor = Color.FromArgb(212, 212, 216);
            _btnSignOut.Font = new Font("Segoe UI", 8F);
            _btnSignOut.Click += delegate { DoSignOut(); };
            _signedInPanel.Controls.Add(_btnSignOut);

            // Error Label
            _lblError = new Label();
            _lblError.Location = new Point(16, 595);
            _lblError.Size = new Size(472, 16);
            _lblError.Font = new Font("Segoe UI", 7.8F);
            _lblError.ForeColor = Color.FromArgb(248, 113, 113);
            Controls.Add(_lblError);

            // Footer
            _chkAutoStart = new CheckBox();
            _chkAutoStart.Text = "Start with Windows";
            _chkAutoStart.Location = new Point(16, 616);
            _chkAutoStart.AutoSize = true;
            _chkAutoStart.ForeColor = Color.FromArgb(212, 212, 216);
            _chkAutoStart.Checked = IsAutoStartEnabled();
            _chkAutoStart.CheckedChanged += delegate { SetAutoStart(_chkAutoStart.Checked); };
            Controls.Add(_chkAutoStart);

            _btnOpenDashboard = new Button();
            _btnOpenDashboard.Text = "Open Dashboard ↗";
            _btnOpenDashboard.Location = new Point(332, 612);
            _btnOpenDashboard.Size = new Size(156, 30);
            _btnOpenDashboard.FlatStyle = FlatStyle.Flat;
            _btnOpenDashboard.BackColor = Color.FromArgb(24, 24, 28);
            _btnOpenDashboard.ForeColor = Color.White;
            _btnOpenDashboard.Font = new Font("Segoe UI", 8.5F, FontStyle.Bold);
            _btnOpenDashboard.Click += delegate { OpenDashboardPage(); };
            Controls.Add(_btnOpenDashboard);

            // System Tray Icon
            ContextMenuStrip trayMenu = new ContextMenuStrip();
            trayMenu.Items.Add("Open StudyTracker PC Guard", null, delegate { RestoreFromTray(); });
            _trayStrictItem = new ToolStripMenuItem("Toggle Strict Shield", null, delegate { ToggleStrictShield(); });
            trayMenu.Items.Add(_trayStrictItem);
            trayMenu.Items.Add("Open Dashboard", null, delegate { OpenDashboardPage(); });
            trayMenu.Items.Add("-");
            trayMenu.Items.Add("Quit", null, delegate
            {
                _allowRealClose = true;
                SaveState();
                _trayIcon.Visible = false;
                Application.Exit();
            });

            _trayIcon = new NotifyIcon();
            _trayIcon.Icon = Icon ?? SystemIcons.Shield;
            _trayIcon.Text = "StudyTracker PC Guard";
            _trayIcon.ContextMenuStrip = trayMenu;
            _trayIcon.Visible = true;
            _trayIcon.DoubleClick += delegate { RestoreFromTray(); };

            FormClosing += MainForm_FormClosing;

            // 1-second tracking heartbeat timer
            _tickTimer = new System.Windows.Forms.Timer();
            _tickTimer.Interval = 1000;
            _tickTimer.Tick += TickTimer_Tick;
            _tickTimer.Start();
        }

        private Label AddMetricBox(Panel parent, int x, string caption)
        {
            Panel box = new Panel();
            box.Location = new Point(x, 60);
            box.Size = new Size(144, 62);
            box.BackColor = Color.FromArgb(9, 9, 11);
            parent.Controls.Add(box);

            Label lblCap = new Label();
            lblCap.Text = caption;
            lblCap.Font = new Font("Segoe UI", 8F);
            lblCap.ForeColor = Color.FromArgb(161, 161, 170);
            lblCap.Location = new Point(10, 8);
            lblCap.AutoSize = true;
            box.Controls.Add(lblCap);

            Label lblVal = new Label();
            lblVal.Text = "0m";
            lblVal.Font = new Font("Consolas", 13F, FontStyle.Bold);
            lblVal.ForeColor = Color.White;
            lblVal.Location = new Point(10, 28);
            lblVal.Size = new Size(124, 24);
            box.Controls.Add(lblVal);
            return lblVal;
        }

        private void GaugePanel_Paint(object sender, PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            Rectangle barRect = new Rectangle(4, 5, _gaugePanel.Width - 8, 8);
            using (LinearGradientBrush brush = new LinearGradientBrush(
                barRect,
                Color.FromArgb(16, 185, 129),
                Color.FromArgb(225, 29, 72),
                0f))
            {
                ColorBlend cb = new ColorBlend(4);
                cb.Colors = new Color[]
                {
                    Color.FromArgb(16, 185, 129),
                    Color.FromArgb(234, 179, 8),
                    Color.FromArgb(249, 115, 22),
                    Color.FromArgb(225, 29, 72)
                };
                cb.Positions = new float[] { 0f, 0.35f, 0.65f, 1f };
                brush.InterpolationColors = cb;
                g.FillRectangle(brush, barRect);
            }

            int markerX = barRect.Left + (int)(barRect.Width * (_riskScore / 100.0));
            Rectangle dotRect = new Rectangle(markerX - 6, 2, 12, 12);
            using (Brush whiteBrush = new SolidBrush(Color.White))
            using (Pen darkPen = new Pen(Color.FromArgb(9, 9, 11), 2))
            {
                g.FillEllipse(whiteBrush, dotRect);
                g.DrawEllipse(darkPen, dotRect);
            }
        }

        private void MainForm_FormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_allowRealClose && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                Hide();
                if (!_shownTrayTip)
                {
                    _shownTrayTip = true;
                    _trayIcon.ShowBalloonTip(
                        2500,
                        "StudyTracker PC Guard",
                        "Still scanning in the system tray! Double-click the tray icon to reopen.",
                        ToolTipIcon.Info
                    );
                }
                return;
            }
            SaveState();
        }

        private void RestoreFromTray()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        private void TickTimer_Tick(object sender, EventArgs e)
        {
            string todayKey = DateTime.Now.ToString("yyyy-MM-dd");
            if (_state.DateKey != todayKey)
            {
                _state.DateKey = todayKey;
                _state.Apps.Clear();
                SaveState();
            }

            // Poll cloud status every 15s and sync usage every 30s
            if (!string.IsNullOrEmpty(_state.AccessToken) && !_isSyncing)
            {
                TimeSpan sincePoll = DateTime.UtcNow - _lastCloudPollTime;
                TimeSpan sinceSync = DateTime.UtcNow - _lastSyncTime;
                if (sinceSync.TotalSeconds >= 30)
                {
                    TriggerBackgroundCloudSync(false);
                }
                else if (sincePoll.TotalSeconds >= 15)
                {
                    TriggerBackgroundCloudSync(false);
                }
            }

            // Scan foreground window only for Pro accounts
            if (!string.IsNullOrEmpty(_state.AccessToken) && _state.IsPro)
            {
                ScanForegroundWindow();
            }

            UpdateUiFromState();
        }

        private void ScanForegroundWindow()
        {
            if (Win32.GetIdleSeconds() >= 60) return;

            IntPtr hwnd = Win32.GetForegroundWindow();
            if (hwnd == IntPtr.Zero) return;

            uint pid;
            Win32.GetWindowThreadProcessId(hwnd, out pid);
            if (pid == 0) return;

            string procName = "";
            try
            {
                using (Process proc = Process.GetProcessById((int)pid))
                {
                    procName = proc.ProcessName;
                }
            }
            catch
            {
                return;
            }

            string title = Win32.GetWindowTitleText(hwnd);
            if (ActivityClassifier.ShouldIgnore(procName, title)) return;

            AppUsageEntry classified = ActivityClassifier.Classify(procName, title, _state.Overrides);

            AppUsageEntry existing;
            if (!_state.Apps.TryGetValue(classified.Id, out existing))
            {
                existing = classified;
                _state.Apps[classified.Id] = existing;
            }
            else
            {
                existing.Category = classified.Category;
                existing.Name = classified.Name;
                existing.Kind = classified.Kind;
            }

            existing.DailySeconds += 1;
            if (_timerActive)
            {
                existing.TimerSeconds += 1;
            }

            if ((existing.DailySeconds + existing.TimerSeconds) % 20 == 0)
            {
                SaveState();
            }

            if (_timerActive && existing.Category == "distracting")
            {
                HandleActiveTimerDistraction(hwnd, existing);
            }
        }

        private void HandleActiveTimerDistraction(IntPtr hwnd, AppUsageEntry item)
        {
            DateTime now = DateTime.UtcNow;

            if (_state.StrictShieldEnabled)
            {
                long handleKey = hwnd.ToInt64();
                DateTime lastMin;
                if (!_minimizeCooldowns.TryGetValue(handleKey, out lastMin) || (now - lastMin).TotalSeconds >= 15)
                {
                    _minimizeCooldowns[handleKey] = now;
                    Win32.ShowWindow(hwnd, Win32.SW_MINIMIZE);
                    ShowAlertBalloon(
                        item.Id,
                        "Strict Focus Shield",
                        string.Format("Minimized {0} while your {1} timer is running!", item.Name, string.IsNullOrEmpty(_timerSubject) ? "Focus" : _timerSubject),
                        ToolTipIcon.Warning,
                        20
                    );
                    return;
                }
            }

            ShowAlertBalloon(
                item.Id,
                "Distraction Detected",
                string.Format("{0} is cutting into your {1} timer. Stay focused!", item.Name, string.IsNullOrEmpty(_timerSubject) ? "Focus" : _timerSubject),
                ToolTipIcon.Warning,
                45
            );
        }

        private void ShowAlertBalloon(string cooldownKey, string title, string body, ToolTipIcon icon, int cooldownSeconds)
        {
            DateTime now = DateTime.UtcNow;
            DateTime last;
            if (_alertCooldowns.TryGetValue(cooldownKey, out last) && (now - last).TotalSeconds < cooldownSeconds)
            {
                return;
            }
            _alertCooldowns[cooldownKey] = now;
            _trayIcon.ShowBalloonTip(3500, title, body, icon);
        }

        private void UpdateUiFromState()
        {
            bool signedIn = !string.IsNullOrEmpty(_state.AccessToken);
            bool pro = signedIn && _state.IsPro;

            _authPanel.Visible = !signedIn;
            _signedInPanel.Visible = signedIn;
            _btnStrictShield.Enabled = pro;
            _btnSyncNow.Enabled = signedIn && !_isSyncing;

            if (!signedIn)
            {
                _bannerPanel.BackColor = Color.FromArgb(24, 24, 28);
                _lblBanner.ForeColor = Color.FromArgb(212, 212, 216);
                _lblBanner.Text = "Sign in below with your StudyTracker Pro account";
                _btnUpgrade.Visible = false;
            }
            else if (!pro)
            {
                _bannerPanel.BackColor = Color.FromArgb(62, 42, 16);
                _lblBanner.ForeColor = Color.FromArgb(253, 230, 138);
                _lblBanner.Text = "PRO Feature — Upgrade to scan & block PC distractions";
                _btnUpgrade.Visible = true;
            }
            else if (_timerActive)
            {
                _bannerPanel.BackColor = Color.FromArgb(16, 52, 38);
                _lblBanner.ForeColor = Color.FromArgb(110, 231, 183);
                _lblBanner.Text = string.Format("LIVE · Studying {0} — Focus Watch Active", _timerSubject);
                _btnUpgrade.Visible = false;
            }
            else
            {
                _bannerPanel.BackColor = Color.FromArgb(24, 24, 28);
                _lblBanner.ForeColor = Color.FromArgb(212, 212, 216);
                _lblBanner.Text = "Standby · Scanning All-Day PC usage";
                _btnUpgrade.Visible = false;
            }

            if (signedIn)
            {
                _lblAccountEmail.Text = _state.UserEmail ?? "Signed In";
                _lblSyncStatus.Text = _lastSyncTime != DateTime.MinValue
                    ? string.Format("Last synced {0}", _lastSyncTime.ToLocalTime().ToString("HH:mm:ss"))
                    : "Connecting to StudyTracker cloud...";
            }

            _lblError.Text = _lastSyncError ?? "";

            // Mode buttons
            bool allDay = _state.SyncScope != "during_study";
            _btnModeAllDay.BackColor = allDay ? Color.White : Color.FromArgb(24, 24, 28);
            _btnModeAllDay.ForeColor = allDay ? Color.Black : Color.FromArgb(180, 180, 190);
            _btnModeTimerOnly.BackColor = !allDay ? Color.White : Color.FromArgb(24, 24, 28);
            _btnModeTimerOnly.ForeColor = !allDay ? Color.Black : Color.FromArgb(180, 180, 190);

            // Strict Shield button
            bool shieldOn = pro && _state.StrictShieldEnabled;
            _btnStrictShield.Text = shieldOn ? "Strict Shield: ON ✓" : "Strict Shield: OFF";
            _btnStrictShield.BackColor = shieldOn ? Color.FromArgb(16, 185, 129) : Color.FromArgb(24, 24, 28);
            _btnStrictShield.ForeColor = shieldOn ? Color.Black : Color.FromArgb(212, 212, 216);
            if (_trayStrictItem != null)
            {
                _trayStrictItem.Text = shieldOn ? "Strict Shield: ON ✓" : "Strict Shield: OFF";
            }

            // Compute metrics
            int distractDaily = 0;
            int distractTimer = 0;
            int totalScreen = 0;
            List<AppUsageEntry> list = new List<AppUsageEntry>(_state.Apps.Values);
            foreach (AppUsageEntry app in list)
            {
                totalScreen += app.DailySeconds;
                if (app.Category == "distracting")
                {
                    distractDaily += app.DailySeconds;
                    distractTimer += app.TimerSeconds;
                }
            }

            EvaluateRiskScore(allDay ? distractDaily : distractTimer, totalScreen);
            _lblRiskScore.Text = string.Format("{0} / 100", _riskScore);
            _lblRiskScore.ForeColor = _riskColor;
            _lblRiskBadge.Text = _riskLabel;
            _lblRiskBadge.ForeColor = _riskColor;
            _gaugePanel.Invalidate();

            _lblDistractToday.Text = FormatDuration(distractDaily);
            _lblDistractTimer.Text = FormatDuration(distractTimer);
            _lblStudyToday.Text = FormatDuration(_studyTodaySeconds);

            // Sort list items
            list.Sort(delegate (AppUsageEntry a, AppUsageEntry b)
            {
                int secA = allDay ? a.DailySeconds : a.TimerSeconds;
                int secB = allDay ? b.DailySeconds : b.TimerSeconds;
                return secB.CompareTo(secA);
            });

            _listApps.BeginUpdate();
            _listApps.Items.Clear();
            int count = 0;
            foreach (AppUsageEntry app in list)
            {
                if (app.DailySeconds <= 0) continue;
                if (count++ >= 25) break;
                ListViewItem row = new ListViewItem(app.Name);
                row.Tag = app.Id;
                row.SubItems.Add(FormatDuration(app.DailySeconds));
                row.SubItems.Add(FormatDuration(app.TimerSeconds));
                string catLabel = app.Category == "distracting"
                    ? "Distracting (" + app.Kind + ")"
                    : (app.Category == "study" ? "Study" : "Neutral");
                row.SubItems.Add(catLabel);
                row.ForeColor = app.Category == "distracting"
                    ? Color.FromArgb(252, 165, 165)
                    : (app.Category == "study" ? Color.FromArgb(110, 231, 183) : Color.FromArgb(212, 212, 216));
                _listApps.Items.Add(row);
            }
            _listApps.EndUpdate();
        }

        private void EvaluateRiskScore(int distractingSeconds, int totalScreenSeconds)
        {
            if (distractingSeconds <= 0)
            {
                _riskScore = 0;
                _riskLabel = "Safe";
                _riskColor = Color.FromArgb(16, 185, 129);
                return;
            }

            double distractMins = distractingSeconds / 60.0;
            double totalMins = Math.Max(totalScreenSeconds, distractingSeconds) / 60.0;
            double studyMins = Math.Max(0, _studyTodaySeconds) / 60.0;
            double effStudyMins = Math.Max(studyMins, totalMins);
            double ratio = effStudyMins > 0 ? Math.Min(1.0, distractMins / effStudyMins) : 0.0;

            double rawScore = (distractMins / 45.0) * 65.0;
            if (distractMins >= 2.0) rawScore += Math.Min(35.0, ratio * 55.0);

            int score = Math.Max(0, Math.Min(100, (int)Math.Round(rawScore)));
            _riskScore = score;

            if (score <= 22) { _riskLabel = "Safe"; _riskColor = Color.FromArgb(16, 185, 129); }
            else if (score <= 44) { _riskLabel = "Moderate"; _riskColor = Color.FromArgb(234, 179, 8); }
            else if (score <= 66) { _riskLabel = "High Risk"; _riskColor = Color.FromArgb(249, 115, 22); }
            else if (score <= 84) { _riskLabel = "Dangerous"; _riskColor = Color.FromArgb(239, 68, 68); }
            else { _riskLabel = "Critical"; _riskColor = Color.FromArgb(225, 29, 72); }
        }

        private void ListApps_DoubleClick(object sender, EventArgs e)
        {
            if (_listApps.SelectedItems.Count == 0 || !_state.IsPro) return;
            string id = _listApps.SelectedItems[0].Tag as string;
            if (string.IsNullOrEmpty(id)) return;

            AppUsageEntry entry;
            if (!_state.Apps.TryGetValue(id, out entry)) return;

            string next = entry.Category == "distracting"
                ? "study"
                : (entry.Category == "study" ? "neutral" : "distracting");
            entry.Category = next;
            _state.Overrides[id] = next;
            SaveState();
            UpdateUiFromState();
            TriggerBackgroundCloudSync(true);
        }

        private void SetSyncScope(string scope)
        {
            _state.SyncScope = scope;
            SaveState();
            UpdateUiFromState();
            TriggerBackgroundCloudSync(true);
        }

        private void ToggleStrictShield()
        {
            if (string.IsNullOrEmpty(_state.AccessToken) || !_state.IsPro)
            {
                OpenPricingPage();
                return;
            }
            _state.StrictShieldEnabled = !_state.StrictShieldEnabled;
            SaveState();
            UpdateUiFromState();
        }

        private void DoSignIn()
        {
            string email = _txtEmail.Text.Trim();
            string password = _txtPassword.Text;
            if (string.IsNullOrEmpty(email) || string.IsNullOrEmpty(password))
            {
                _lastSyncError = "Enter both email and password.";
                UpdateUiFromState();
                return;
            }

            _btnSignIn.Enabled = false;
            _btnSignIn.Text = "Connecting...";
            _lastSyncError = "";

            ThreadPool.QueueUserWorkItem(delegate
            {
                string access, refresh, uid, resolvedEmail;
                long expMs;
                string err = SupabaseBridge.SignIn(email, password, out access, out refresh, out expMs, out uid, out resolvedEmail);

                BeginInvoke(new MethodInvoker(delegate
                {
                    _btnSignIn.Enabled = true;
                    _btnSignIn.Text = "Connect";
                    if (err != null)
                    {
                        _lastSyncError = err;
                        UpdateUiFromState();
                        return;
                    }

                    _state.AccessToken = access;
                    _state.RefreshToken = refresh;
                    _state.TokenExpiresAtMs = expMs;
                    _state.UserId = uid;
                    _state.UserEmail = resolvedEmail;
                    _txtPassword.Text = "";
                    SaveState();
                    UpdateUiFromState();
                    TriggerBackgroundCloudSync(true);
                }));
            });
        }

        private void DoSignOut()
        {
            _state.AccessToken = "";
            _state.RefreshToken = "";
            _state.TokenExpiresAtMs = 0;
            _state.UserId = "";
            _state.IsPro = false;
            _state.StrictShieldEnabled = false;
            _timerActive = false;
            _timerSubject = "";
            _lastSyncError = "";
            SaveState();
            UpdateUiFromState();
        }

        private void TriggerBackgroundCloudSync(bool forceUpload)
        {
            if (_isSyncing || string.IsNullOrEmpty(_state.AccessToken)) return;
            _isSyncing = true;

            PersistedState snapshot = _state;
            List<AppUsageEntry> copyList = new List<AppUsageEntry>(_state.Apps.Values);
            bool allowUpload = forceUpload || (DateTime.UtcNow - _lastSyncTime).TotalSeconds >= 28;

            ThreadPool.QueueUserWorkItem(delegate
            {
                bool pro;
                bool active;
                string subj;
                int studySecs;
                string err = SupabaseBridge.FetchProfileAndTimer(snapshot, out pro, out active, out subj, out studySecs);
                if (err == null && pro && allowUpload)
                {
                    string upErr = SupabaseBridge.UpsertDesktopScreenTime(snapshot, copyList);
                    if (upErr != null) err = upErr;
                }

                try
                {
                    BeginInvoke(new MethodInvoker(delegate
                    {
                        _isSyncing = false;
                        _lastCloudPollTime = DateTime.UtcNow;
                        if (err == null)
                        {
                            _lastSyncError = "";
                            if (allowUpload && pro) _lastSyncTime = DateTime.UtcNow;
                        }
                        else
                        {
                            _lastSyncError = err;
                        }
                        _timerActive = active;
                        _timerSubject = subj;
                        _studyTodaySeconds = studySecs;
                        SaveState();
                        UpdateUiFromState();
                    }));
                }
                catch
                {
                    _isSyncing = false;
                }
            });
        }

        private void OpenDashboardPage()
        {
            OpenUrl(GeneratedConfig.DashboardUrl);
        }

        private void OpenPricingPage()
        {
            OpenUrl(GeneratedConfig.PricingUrl);
        }

        private static void OpenUrl(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch { }
        }

        private static bool IsAutoStartEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegKey, false))
                {
                    return key != null && key.GetValue(RunAppName) != null;
                }
            }
            catch { return false; }
        }

        private static void SetAutoStart(bool enable)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegKey, true))
                {
                    if (key == null) return;
                    if (enable) key.SetValue(RunAppName, "\"" + Application.ExecutablePath + "\"");
                    else key.DeleteValue(RunAppName, false);
                }
            }
            catch { }
        }

        private PersistedState LoadState()
        {
            try
            {
                if (!File.Exists(StatePath)) return new PersistedState();
                string raw = File.ReadAllText(StatePath, Encoding.UTF8);
                PersistedState loaded = _json.Deserialize<PersistedState>(raw);
                if (loaded == null) return new PersistedState();
                if (loaded.Overrides == null) loaded.Overrides = new Dictionary<string, string>();
                if (loaded.Apps == null) loaded.Apps = new Dictionary<string, AppUsageEntry>();
                string todayKey = DateTime.Now.ToString("yyyy-MM-dd");
                if (loaded.DateKey != todayKey)
                {
                    loaded.DateKey = todayKey;
                    loaded.Apps.Clear();
                }
                return loaded;
            }
            catch
            {
                return new PersistedState();
            }
        }

        private void SaveState()
        {
            try
            {
                if (!Directory.Exists(AppDataDir)) Directory.CreateDirectory(AppDataDir);
                File.WriteAllText(StatePath, _json.Serialize(_state), Encoding.UTF8);
            }
            catch { }
        }

        private static string FormatDuration(int totalSeconds)
        {
            int safe = Math.Max(0, totalSeconds);
            if (safe == 0) return "0m";
            if (safe < 60) return safe + "s";
            int mins = safe / 60;
            int hrs = mins / 60;
            int rem = mins % 60;
            if (hrs > 0 && rem > 0) return string.Format("{0}h {1}m", hrs, rem);
            if (hrs > 0) return hrs + "h";
            return mins + "m";
        }
    }

    internal static class Program
    {
        [STAThread]
        public static void Main()
        {
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;

            bool createdNew;
            using (Mutex mutex = new Mutex(true, "StudyTracker_PC_Guard_SingleInstance", out createdNew))
            {
                if (!createdNew)
                {
                    MessageBox.Show(
                        "StudyTracker PC Guard is already running — check your Windows System Tray near the clock.",
                        "StudyTracker PC Guard",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm());
            }
        }
    }
}
