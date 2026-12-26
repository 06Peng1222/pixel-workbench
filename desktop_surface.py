"""Per-pixel alpha drawing for the Windows desktop pet."""

import ctypes as ct
from ctypes import wintypes as win


CELL = 48
FRAMES = 8
WS_EX_LAYERED = 0x00080000
WS_EX_NOACTIVATE = 0x08000000
GWL_EXSTYLE = -20
ULW_ALPHA = 2
AC_SRC_ALPHA = 1
PARGB32 = 0x000E200B


class BitmapInfo(ct.Structure):
    _fields_ = [
        ("size", win.DWORD), ("width", win.LONG), ("height", win.LONG),
        ("planes", win.WORD), ("bits", win.WORD), ("compression", win.DWORD),
        ("image_size", win.DWORD), ("x_pixels_per_meter", win.LONG),
        ("y_pixels_per_meter", win.LONG), ("colors", win.DWORD), ("important_colors", win.DWORD),
    ]


class StartupInput(ct.Structure):
    _fields_ = [("version", win.UINT), ("debug_callback", ct.c_void_p),
                ("suppress_thread", win.BOOL), ("suppress_codecs", win.BOOL)]


class Blend(ct.Structure):
    _fields_ = [("operation", win.BYTE), ("flags", win.BYTE),
                ("opacity", win.BYTE), ("alpha_format", win.BYTE)]


def api(library, name, result, *arguments):
    function = getattr(library, name)
    function.restype = result
    function.argtypes = arguments
    return function


def window_handle(window):
    get_ancestor = api(ct.windll.user32, "GetAncestor", win.HWND, win.HWND, win.UINT)
    return get_ancestor(window.winfo_id(), 2)  # GA_ROOT, the Tk wrapper HWND


def enable_dpi_awareness():
    # Set the launcher process' DPI mode before Tk creates its first HWND.
    ct.windll.user32.SetProcessDPIAware()


def window_dpi(window):
    dpi = getattr(ct.windll.user32, "GetDpiForWindow", None)
    if dpi:
        dpi.argtypes = [win.HWND]
        dpi.restype = win.UINT
        current = dpi(window_handle(window))
        if current:
            return current
    return round(float(window.tk.call("tk", "scaling")) * 72)


class SpriteSurface:
    def __init__(self, window, png, size, rows):
        self.hwnd = window_handle(window)
        self.size = size
        self.previous = None
        user32, gdi32, gdip = ct.windll.user32, ct.windll.gdi32, ct.windll.gdiplus
        # LONG_PTR is a signed integer with pointer width. Use the 32-bit exports on 32-bit Python.
        name = "WindowLongPtrW" if ct.sizeof(ct.c_void_p) == 8 else "WindowLongW"
        get_style = api(user32, "Get" + name, ct.c_ssize_t, win.HWND, ct.c_int)
        set_style = api(user32, "Set" + name, ct.c_ssize_t, win.HWND, ct.c_int, ct.c_ssize_t)
        style = get_style(self.hwnd, GWL_EXSTYLE)
        set_style(self.hwnd, GWL_EXSTYLE, style | WS_EX_LAYERED | WS_EX_NOACTIVATE)
        self.update_window = api(user32, "UpdateLayeredWindow", win.BOOL, win.HWND, win.HDC,
                                 ct.POINTER(win.POINT), ct.POINTER(win.SIZE), win.HDC,
                                 ct.POINTER(win.POINT), win.DWORD, ct.POINTER(Blend), win.DWORD)
        self.select_object = api(gdi32, "SelectObject", win.HANDLE, win.HDC, win.HANDLE)
        self.delete_object = api(gdi32, "DeleteObject", win.BOOL, win.HANDLE)
        self.delete_dc = api(gdi32, "DeleteDC", win.BOOL, win.HDC)
        self.dispose_image = api(gdip, "GdipDisposeImage", ct.c_int, ct.c_void_p)
        self.delete_graphics = api(gdip, "GdipDeleteGraphics", ct.c_int, ct.c_void_p)
        self.shutdown = api(gdip, "GdiplusShutdown", None, ct.c_size_t)
        self.token = ct.c_size_t()
        self.pixels = ct.c_void_p()
        self.image, self.buffer, self.graphics = (ct.c_void_p() for _ in range(3))
        self.dc = self.dib = self.original = None
        try:
            self.dc = api(gdi32, "CreateCompatibleDC", win.HDC, win.HDC)(None)
            if not self.dc:
                raise ct.WinError()
            info = BitmapInfo(ct.sizeof(BitmapInfo), size, -size, 1, 32)
            self.dib = api(gdi32, "CreateDIBSection", win.HANDLE, win.HDC, ct.POINTER(BitmapInfo),
                           win.UINT, ct.POINTER(ct.c_void_p), win.HANDLE, win.DWORD)(
                               self.dc, ct.byref(info), 0, ct.byref(self.pixels), None, 0
                           )
            if not self.dib:
                raise ct.WinError()
            self.original = self.select_object(self.dc, self.dib)
            self.check(api(gdip, "GdiplusStartup", ct.c_int, ct.POINTER(ct.c_size_t),
                           ct.POINTER(StartupInput), ct.c_void_p)(
                               ct.byref(self.token), ct.byref(StartupInput(1)), None
                           ))
            load = api(gdip, "GdipCreateBitmapFromFile", ct.c_int, win.LPCWSTR, ct.POINTER(ct.c_void_p))
            self.check(load(str(png), ct.byref(self.image)))
            for dimension, expected in (("Width", CELL * FRAMES), ("Height", CELL * rows)):
                actual = win.UINT()
                measure = api(gdip, f"GdipGetImage{dimension}", ct.c_int, ct.c_void_p, ct.POINTER(win.UINT))
                self.check(measure(self.image, ct.byref(actual)))
                if actual.value != expected:
                    raise ValueError("Unexpected desktop pet sprite dimensions")
            create = api(gdip, "GdipCreateBitmapFromScan0", ct.c_int, *([ct.c_int] * 4),
                         ct.c_void_p, ct.POINTER(ct.c_void_p))
            self.check(create(size, size, size * 4, PARGB32, self.pixels, ct.byref(self.buffer)))
            context = api(gdip, "GdipGetImageGraphicsContext", ct.c_int, ct.c_void_p, ct.POINTER(ct.c_void_p))
            self.check(context(self.buffer, ct.byref(self.graphics)))
            api(gdip, "GdipSetCompositingMode", ct.c_int, ct.c_void_p, ct.c_int)(self.graphics, 1)
            api(gdip, "GdipSetInterpolationMode", ct.c_int, ct.c_void_p, ct.c_int)(self.graphics, 5)
            api(gdip, "GdipSetPixelOffsetMode", ct.c_int, ct.c_void_p, ct.c_int)(self.graphics, 4)
            self.draw_image = api(gdip, "GdipDrawImageRectRectI", ct.c_int, ct.c_void_p, ct.c_void_p,
                                  *([ct.c_int] * 9), ct.c_void_p, ct.c_void_p, ct.c_void_p)
        except (OSError, ValueError):
            self.close()
            raise

    @staticmethod
    def check(status):
        if status:
            raise OSError(f"GDI+ status {status} while drawing the desktop pet")

    def draw(self, pose, frame, x, y, *, force=False):
        current = (pose, frame, x, y)
        if self.previous == current and not force:
            return
        if self.previous is None or self.previous[:2] != current[:2]:
            ct.memset(self.pixels, 0, self.size * self.size * 4)
            self.check(self.draw_image(self.graphics, self.image, 0, 0, self.size, self.size,
                                       frame * CELL, pose * CELL, CELL, CELL, 2, None, None, None))
        bounds = win.SIZE(self.size, self.size)
        destination, source = win.POINT(x, y), win.POINT(0, 0)
        blend = Blend(0, 0, 255, AC_SRC_ALPHA)
        if not self.update_window(self.hwnd, None, ct.byref(destination), ct.byref(bounds), self.dc,
                                  ct.byref(source), 0, ct.byref(blend), ULW_ALPHA):
            raise ct.WinError()
        self.previous = current

    def close(self):
        if self.graphics:
            self.delete_graphics(self.graphics)
        for bitmap in (self.buffer, self.image):
            if bitmap:
                self.dispose_image(bitmap)
        if self.token:
            self.shutdown(self.token)
        if self.original:
            self.select_object(self.dc, self.original)
        if self.dib:
            self.delete_object(self.dib)
        if self.dc:
            self.delete_dc(self.dc)
