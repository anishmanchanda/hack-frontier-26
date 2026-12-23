"""Start an offscreen Chromium, run a local Playwright command, then close it."""
import os, socket, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
import PySide6
from PySide6.QtCore import QFileInfo, QUrl

qt = Path(PySide6.__file__).parent / "Qt"
restricted_mac = sys.platform == "darwin" and not QFileInfo(str(qt)).canonicalFilePath()


def offscreen_plugin():
    """Qt cannot discover plugins when a workspace parent is unreadable.

    Register the wheel's offscreen platform in memory via Qt's QStaticPlugin
    API. The structure and symbols below are specific to the pinned macOS Qt.
    """
    import ctypes as c
    assert PySide6.__version__ == "6.12.1"
    core = c.CDLL(str(qt / "lib/QtCore.framework/Versions/A/QtCore"))
    plugin = c.CDLL(str(qt / "plugins/platforms/libqoffscreen.dylib"))

    class Meta(c.Structure):
        _fields_ = [("data", c.c_void_p), ("size", c.c_ssize_t)]

    class Plugin(c.Structure):
        _fields_ = [("instance", c.c_void_p), ("size", c.c_ssize_t), ("data", c.c_void_p)]

    plugin.qt_plugin_query_metadata_v2.restype = Meta
    meta = plugin.qt_plugin_query_metadata_v2()
    register = core._Z29qRegisterStaticPluginFunction13QStaticPlugin
    register.restype, register.argtypes = None, [Plugin]
    register(Plugin(c.cast(plugin.qt_plugin_instance, c.c_void_p), meta.size, meta.data))
    return plugin


if len(sys.argv) == 2:
    if restricted_mac:
        platform_plugin = offscreen_plugin()
    from PySide6.QtWebEngineWidgets import QWebEngineView
    from PySide6.QtWidgets import QApplication
    app = QApplication(sys.argv)
    view = QWebEngineView()
    view.resize(1280, 800)
    view.setUrl(QUrl("about:blank"))
    view.show()
    sys.exit(app.exec())

port, command = int(sys.argv[1]), sys.argv[2:]
with socket.socket() as probe:
    probe.bind(("127.0.0.1", port))
env = {**os.environ, "QT_QPA_PLATFORM": "offscreen", "QTWEBENGINE_REMOTE_DEBUGGING": f"127.0.0.1:{port}",
       "QT_MAC_DISABLE_FOREGROUND_APPLICATION_TRANSFORM": "1", "LSBackgroundOnly": "1", "__LSBackgroundOnly": "1",
       "QTWEBENGINE_DISABLE_SANDBOX": "1",
       "QTWEBENGINE_CHROMIUM_FLAGS": "--headless --ozone-platform=headless --enable-features=NetworkServiceInProcess2 "
       "--no-sandbox --single-process --in-process-gpu --disable-gpu --disable-audio-output --autoplay-policy=no-user-gesture-required"}

with tempfile.TemporaryDirectory() as links, open(".cache/qt-browser.log", "w") as log:
    if restricted_mac:
        # Chromium requires a resolvable directory. Only short-lived symlinks
        # go in the system temp directory. All assets remain in the checkout.
        web = qt / "lib/QtWebEngineCore.framework"
        resources = web / "Resources"
        for folder in (resources, resources / "qtwebengine_locales"):
            for f in folder.iterdir():
                if f.is_file():
                    (Path(links) / f.name).symlink_to(f)
        env.update(QTWEBENGINE_RESOURCES_PATH=links, QTWEBENGINE_LOCALES_PATH=links,
                   QTWEBENGINEPROCESS_PATH=str(web / "Helpers/QtWebEngineProcess.app/Contents/MacOS/QtWebEngineProcess"))
    browser = subprocess.Popen([sys.executable, __file__, str(port)], env=env, stdout=log, stderr=log)
    try:
        url = f"http://127.0.0.1:{port}"
        end = time.monotonic() + 120
        while browser.poll() is None and time.monotonic() < end:
            try:
                urllib.request.urlopen(url + "/json/version", timeout=2).read()
            except OSError:
                time.sleep(0.3)
            else:
                sys.exit(subprocess.run(command, env={**os.environ, "UNHEARD_CDP": url}).returncode)
        sys.exit("Chromium failed to start. See .cache/qt-browser.log.")
    finally:
        browser.kill()
        browser.wait()
