const {app, start_server} = require('./app')

const LISTEN_PORT = 8090

function listen()
{
	app.listen(LISTEN_PORT)
	console.log(`Listening on port ${LISTEN_PORT}`)
}

start_server(listen)