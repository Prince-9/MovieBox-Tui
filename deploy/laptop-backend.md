# Laptop backend and Vercel frontend

Run `./scripts/start-laptop-backend.ps1` on the laptop. The backend listens on
`127.0.0.1:18787` and requires HTTP Basic authentication. The username is
`moviebox` and the password comes from `.local/vercel-web-password.txt`.
Keep the password private.

Provide an HTTPS reverse-proxy endpoint that forwards to the laptop's loopback
port 18787. Preserve the Authorization header and support streaming and Range
requests. Do not expose the backend without its password protection.

For the Vercel project, set `MOVIEBOX_BACKEND_URL` to that HTTPS origin and
`MOVIEBOX_WEB_BASIC_PASSWORD` to the same password in the laptop file.
Use the frontend build configuration in `vercel.json` and set the project
framework preset to Other. Redeploy after setting the variables.

The frontend signs in through `/api/session`. Its server-side proxy forwards
authenticated API requests to the laptop. The laptop must remain awake and
connected. Vercel function duration and streaming limits apply to proxied video.
Downloads run on the laptop and use its disk.

The previous container deployment remains available using
`docker build -f deploy/Dockerfile.vercel .`.
