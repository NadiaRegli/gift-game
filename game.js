const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

window.addEventListener("resize", resize);
resize();

// sanity check: pink square
ctx.fillStyle = "#ff69b4";
ctx.fillRect(100, 100, 50, 50);
