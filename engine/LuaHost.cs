using System;
using System.Runtime.InteropServices;

// Minimal Windows launcher for the Lua runtime that ships with PoB2.
static class LuaHost {
    const string Library = @"..\runtime\lua51.dll";
    [DllImport(Library)] static extern IntPtr luaL_newstate();
    [DllImport(Library)] static extern void luaL_openlibs(IntPtr state);
    [DllImport(Library)] static extern int luaL_loadfile(IntPtr state, string path);
    [DllImport(Library)] static extern int lua_pcall(IntPtr state, int args, int results, int error);
    [DllImport(Library)] static extern IntPtr lua_tolstring(IntPtr state, int index, IntPtr length);
    [DllImport(Library)] static extern void lua_close(IntPtr state);

    static int Main() {
        IntPtr state = luaL_newstate();
        if (state == IntPtr.Zero) return 1;
        try {
            luaL_openlibs(state);
            if (luaL_loadfile(state, "../../calculate.lua") != 0 || lua_pcall(state, 0, 0, 0) != 0) {
                Console.Error.WriteLine(Marshal.PtrToStringAnsi(lua_tolstring(state, -1, IntPtr.Zero)));
                return 1;
            }
            return 0;
        } finally {
            lua_close(state);
        }
    }
}
