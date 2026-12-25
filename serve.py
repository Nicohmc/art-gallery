"""啟動網站: python3 serve.py        只有這台電腦能開
            python3 serve.py --lan  同一個 Wi-Fi 的平板也能開"""
import functools, http.server, os, socket, sys

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, fmt, *a):
        if len(a) > 1 and str(a[1])[:1] in '45': super().log_message(fmt, *a)

lan, port = '--lan' in sys.argv, 5191
s = http.server.ThreadingHTTPServer(('0.0.0.0' if lan else '127.0.0.1', port), functools.partial(H, directory=os.path.dirname(os.path.abspath(__file__))))
print(f'電腦: http://localhost:{port}')
if lan:
    c = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); c.connect(('192.0.2.1', 9)); print(f'平板: http://{c.getsockname()[0]}:{port}')
sys.stdout.flush(); s.serve_forever()
