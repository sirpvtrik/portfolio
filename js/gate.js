// Várakozás a betöltő álló szakaszáig (Patrik: „akár egy picit hosszabb töltés az elején, de az is úgy töltsön, hogy ne
// akadjon”). A jelenet felépítése (a modulok nehéz része) és az első rajzolás eddig a betöltő vonal-animációja alatt
// futott: a fő szál ilyenkor tizedmásodpercekig állt, és a vonal kirajzolódása megakadt. Most a böngésző a modulokat
// ugyanúgy korán letölti és előkészíti, de a scene.js (és minden, ami rá épül) csak akkor fut le, amikor a logó kitöltése
// véget ért (intro.js: MPIntro.gate), a kész logó kitartása alatt, amikor semmi nem mozog. A scene.js ezt importálja elsőként.
const I = window.MPIntro;
if (I && I.gate) await I.gate;
export {};
