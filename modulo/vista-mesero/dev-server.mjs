import http from "node:http";
import path from "node:path";

import {
    readFile
} from "node:fs/promises";

import {
    fileURLToPath
} from "node:url";

const root = path.dirname(
    fileURLToPath(import.meta.url)
);

const tipos = {

    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg"

};

const servidor = http.createServer(
    async (req, res) => {

        try {

            if (!["GET", "HEAD"].includes(req.method)) {

                res.writeHead(405);
                res.end();

                return;

            }

            const url = new URL(
                req.url,
                "http://localhost"
            );

            const ruta = decodeURIComponent(
                url.pathname
            );

            const archivo = path.resolve(
                root,
                `.${ruta === "/" ? "/index.html" : ruta}`
            );

            const relativo = path.relative(root, archivo);

            if (
                relativo.startsWith("..")
                || path.isAbsolute(relativo)
            ) {

                res.writeHead(403);
                res.end("Acceso denegado");

                return;

            }

            const contenido = await readFile(archivo);

            res.writeHead(200, {
                "Content-Type":
                    tipos[path.extname(archivo)]
                    || "application/octet-stream",

                "Cache-Control": "no-store"
            });

            res.end(
                req.method === "HEAD"
                    ? undefined
                    : contenido
            );

        } catch {

            res.writeHead(404, {
                "Content-Type": "text/plain; charset=utf-8"
            });

            res.end("Archivo no encontrado");

        }

    }
);

servidor.listen(4175, "127.0.0.1", () => {

    console.log(
        "DEVORA Mesero: http://localhost:4175"
    );

});