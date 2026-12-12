"""Register one Chrome host for the current user only. Called by the .command launchers."""
import base64
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile

HERE = Path(__file__).resolve().parent
APP = Path.home() / 'Library/Application Support'
DATA = APP / 'DeepSeekChan Codex'
NATIVE = DATA / 'chrome-native-host.py'
HOST = 'kr.deepseekchan.codex'
REGISTRY = APP / 'Google/Chrome/NativeMessagingHosts' / (HOST + '.json')
ORIGIN = 'chrome-extension://onmoafecldphffcabaolhdkmfdnmiifi/'


def atomic(path, content, mode):
    path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
    if path.parent.is_symlink() or path.parent.stat().st_uid != os.getuid():
        raise OSError('등록 경로의 소유자를 확인해 주세요.')
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix='.chan-')
    try:
        with os.fdopen(fd, 'wb') as f:
            os.fchmod(f.fileno(), mode)
            f.write(content)
        os.replace(tmp, path)
    finally:
        Path(tmp).unlink(missing_ok=True)


def register(install):
    os.umask(0o077)
    if REGISTRY.is_symlink() or NATIVE.is_symlink() or DATA.is_symlink() or REGISTRY.parent.is_symlink():
        raise OSError('등록 위치에 심볼릭 링크가 있습니다.')
    if REGISTRY.exists():
        current = json.loads(REGISTRY.read_text())
        if current.get('path') != str(NATIVE) or current.get('allowed_origins') != [ORIGIN]:
            raise OSError('같은 이름의 다른 연결을 발견하여 중단했습니다.')
    if not install:
        REGISTRY.unlink(missing_ok=True)
        NATIVE.unlink(missing_ok=True)
        (DATA / 'web-state.json').unlink(missing_ok=True)
        print('ChatGPT 웹 연결을 해제했어요. Chrome 확장 프로그램은 Chrome에서 별도로 삭제해 주세요.')
        return
    public = json.loads((HERE / 'extension/manifest.json').read_text())['key']
    digest = hashlib.sha256(base64.b64decode(public, validate=True)).hexdigest()[:32]
    expected_id = ''.join(chr(97 + int(n, 16)) for n in digest)
    if ORIGIN != 'chrome-extension://' + expected_id + '/':
        raise ValueError('확장 프로그램 키가 일치하지 않습니다.')
    native = (HERE / 'native_host.py').read_bytes()
    if ORIGIN.encode() not in native:
        raise ValueError('웹 연결 프로그램의 ID를 확인해 주세요.')
    config = {'name': HOST, 'description': 'DeepSeek Chan for Codex and ChatGPT',
              'path': str(NATIVE), 'type': 'stdio', 'allowed_origins': [ORIGIN]}
    atomic(NATIVE, native, 0o700)
    atomic(REGISTRY, json.dumps(config, indent=2).encode('ascii'), 0o600)
    print('이 Mac 사용자에게 웹 연결을 등록했어요. Chrome에서 extension 폴더를 불러온 뒤 ChatGPT 탭을 새로고침해 주세요.')


if __name__ == '__main__':
    if sys.argv[1:] not in (['install'], ['remove']):
        sys.exit('사용법: register.py install 또는 remove')
    try:
        register(sys.argv[1] == 'install')
    except (ValueError, OSError, KeyError, AttributeError) as error:
        sys.exit('웹 연결 설정 실패 · ' + str(error))
