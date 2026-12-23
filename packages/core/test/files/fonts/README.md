- [Omnibus-Type/ArchivoBlack@30a0eb7](https://github.com/Omnibus-Type/ArchivoBlack/tree/30a0eb7112a7b84e45f922c70bf53644dbfb0c74)

  ```shellsession
  $ uv run --with fonttools==4.63.0 --with brotli==1.2.0 --with zopfli==0.4.3 pyftsubset ArchivoBlack-Regular.ttf --text='1.' --flavor=woff2 --output-file=archivo-black-subset.woff2 --name-IDs='*'
  ```

- [notofonts/noto-cjk@9b0f143](https://github.com/notofonts/noto-cjk/tree/9b0f1436e455d902de067a2501422e5dc71ad16b)

  ```shellsession
  $ uv run --with fonttools==4.63.0 --with brotli==1.2.0 --with zopfli==0.4.3 pyftsubset Serif/OTF/Japanese/NotoSerifCJKjp-Regular.otf --unicodes='U+0020-007E,U+00A0-00FF,U+0301,U+0307,U+2000-206F,U+20A9,U+2190,U+2460,U+3000-30FF,U+3131,U+314F,U+339D,U+FB03,U+FF00-FFEF' --text='国國字年引後文日月本次漢用発行語贰陆' --layout-features='ccmp,locl,vert,vrt2,halt,vhal,palt,vpal,kern,vkrn,mark' --flavor=woff2 --output-file=noto-serif-cjk-jp-subset.woff2 --name-IDs='*'
  ```
