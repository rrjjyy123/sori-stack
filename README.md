# 소리쌓기

목소리와 드럼을 한 겹씩 쌓아 음악을 만드는 교실용 루프스테이션입니다.

https://rrjjyy123.github.io/sori-stack/

- 4, 3, 2, 1 다음에 녹음이 시작되고, 정한 마디가 끝나면 저절로 되풀이됩니다.
- 로그인이 없고, 녹음은 서버로 보내지 않으며 쓰는 기기에만 저장됩니다.
- 드럼(버추얼 드럼, 드럼 머신), 피아노, 기타(줄, 코드), 베이스, 실로폰, 바이올린, 리코더, 트럼펫을 연주해 쌓습니다.

## 실행

빌드 없이 정적 파일로 동작합니다. 마이크는 HTTPS나 localhost에서만 쓸 수 있습니다.

```
python -m http.server 5197
```

`main`에 푸시하면 GitHub Pages에 반영됩니다.

고친 뒤에는 `index.html`, `js/`의 `?v=숫자`와 `sw.js`의 `V`를 같은 숫자로 올려야 쓰던 기기에도 바로 반영됩니다. 소리 파일을 바꾸면 `sw.js`의 `SND` 번호도 올립니다.

## 출처

`sounds/`의 기타·베이스·바이올린 소리는 [nbrosowsky/tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments)([CC BY 3.0](https://creativecommons.org/licenses/by/3.0/))의 녹음을 짧게 자르고 다듬은 것입니다.

나머지 악기 소리는 FluidR3 GM 사운드폰트(Frank Wen, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/us/))를 음별 mp3로 바꾼 [gleitz/midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts)와 [paulrosen/midi-js-soundfonts](https://github.com/paulrosen/midi-js-soundfonts)에서 가져왔습니다.
