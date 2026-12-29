/** Netflix breaks when its video is moved from outside: only its own player may, in the page's own world. */
document.addEventListener("ss-speed-seek", (e) => {
  try {
    const { videoPlayer } = window.netflix.appContext.state.playerApp.getAPI();
    for (const id of videoPlayer.getAllPlayerSessionIds()) {
      const player = videoPlayer.getVideoPlayerBySessionId(id);
      player.seek(player.getCurrentTime() + e.detail * 1000);
    }
  } catch {}
});
