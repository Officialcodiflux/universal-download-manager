#!/usr/bin/env bash
# Run from an empty work directory on Ubuntu 24.04 with the archives alongside this file.
# Toolchain: sudo apt-get install build-essential gcc-mingw-w64-x86-64-win32 nasm pkg-config xz-utils
set -euo pipefail
export LC_ALL=C
work="$PWD"
mkdir -p source out prefix
cp "$0" source/windows-media.sh
fetch() {
  local archive="$1" digest="$2" url="$3"
  if [ ! -f "$archive" ]; then
    curl --fail --location --retry 3 --proto '=https' --proto-redir '=https' --output "$archive" "$url"
  fi
  echo "$digest  $archive" | sha256sum -c -
  cp "$archive" source/
  tar -xf "$archive"
}
fetch ffmpeg-8.0.1.tar.xz 05ee0b03119b45c0bdb4df654b96802e909e0a752f72e4fe3794f487229e5a41 https://ffmpeg.org/releases/ffmpeg-8.0.1.tar.xz
fetch lame-3.100.tar.gz ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e https://deb.debian.org/debian/pool/main/l/lame/lame_3.100.orig.tar.gz
export CC=x86_64-w64-mingw32-gcc-win32
jobs=$(nproc)
(
  cd lame-3.100 || exit 1
  CFLAGS='-O2 -fcommon' ./configure --prefix="$work/prefix" --host=x86_64-w64-mingw32 \
    --enable-static --disable-shared --disable-frontend --disable-decoder --disable-nasm || exit 1
  make -j"$jobs" || exit 1
  make install
) >lame.log 2>&1 || { tail -100 lame.log; exit 1; }
export PKG_CONFIG_LIBDIR="$work/prefix/lib/pkgconfig"
cd ffmpeg-8.0.1
./configure --arch=x86_64 --target-os=mingw32 --cross-prefix=x86_64-w64-mingw32- --cc="$CC" \
  --disable-autodetect --disable-debug --disable-doc --disable-network --disable-avdevice \
  --disable-ffprobe --disable-ffplay --disable-everything --enable-static --disable-shared \
  --enable-libmp3lame --enable-protocol=file,pipe --enable-demuxers --enable-parsers --enable-bsfs \
  --enable-muxer=mp4,mov,mp3 --enable-encoder=libmp3lame \
  --enable-decoder='aac*,ac3*,eac3,alac,flac,mp3*,mp2*,opus,vorbis,pcm*,wmav*,truehd,dca,h264,hevc,av1,vp8,vp9,mpeg*,mjpeg' \
  --enable-filter=aresample,aformat,anull,atrim,format,null,trim \
  --extra-cflags="-I$work/prefix/include" --extra-ldflags="-L$work/prefix/lib -static -static-libgcc" \
  > ../configure.log 2>&1 || { tail -60 ../configure.log; tail -40 ffbuild/config.log; exit 1; }
make -j"$jobs" ffmpeg.exe > ../media.log 2>&1 || { tail -90 ../media.log; exit 1; }
cp ffmpeg.exe ../out/
cp COPYING.LGPLv2.1 ../out/ffmpeg.exe.LICENSE
cp ../lame-3.100/COPYING ../out/LAME-LICENSE.txt
cp ../configure.log ../out/ffmpeg.exe.README
cd ..
"$CC" --version > source/toolchain.txt
dpkg-query -W 'gcc-mingw*' 'binutils-mingw*' nasm make >> source/toolchain.txt
x86_64-w64-mingw32-objdump -p out/ffmpeg.exe | grep 'DLL Name' | tee -a source/toolchain.txt
sha256sum out/ffmpeg.exe >> source/toolchain.txt
cp out/ffmpeg.exe.README source/
tar -cf out/UDM-Media-Source.tar -C source .
