// import express module
const express = require('express')
// import filesystem module
const fs = require('fs')

// instantiate express
const app = express()

// set up static dependency resolution
app.use(express.static("client"))

// expect JSON for all incoming requests
app.use(express.json())

let pens = []
let refills = []

// load pens and refills from files
// we execute this synchronously because we're not listening yet, 
// and hence do not care about blocking the event loop
try 
{
	pens = JSON.parse(fs.readFileSync('pens.json', 'utf8'));
}
catch (e)
{	
	// file didn't exist
	if (e.code !== 'ENOENT')
		throw e
}
try
{
	refills = JSON.parse(fs.readFileSync('refills.json', 'utf8'));
}
catch (e)
{	
	// file didn't exist
	if (e.code !== 'ENOENT')
		throw e
}

// sequenced IDs used for objects
// yes, this will not scale or behave correctly, as gaps will be left in the sequence
// however it is stable - an id solution based on the array offset is not
// a proper solution to this problem uses a database anyway
let pen_max_id = pens.length > 0 ? pens[pens.length - 1].id : 0
let refill_max_id = refills.length > 0 ? refills[refills.length - 1].id : 0

/// <summary>GET handler for the list of all pens.
/// Replies with the JSON array of all pens.
/// </summary>
app.get("/pens/list", (req, resp) => {
	resp.json(pens)
})

/// <summary>GET handler for single pen requests. Expects a numerical ID for a pen.
/// Replies with the JSON object corresponding to the pen with the sent ID, or else an appropriate error code and message.</summary>
/// <param="req">Client request.</param>
/// <param="resp">Server response structure.</param>
app.get("/pens/:id", (req, resp) => {
	let id = parseInt(req.params.id, 10)

	// check whether integral ID was supplied
	if (isNaN(id))
	{
		resp.status(400).json({"error": "Bad request: You must provide a valid pen ID."})
		return
	}

	// check whether ID has ever been allocated
	if (id > pen_max_id)
	{
		resp.status(404).json({"error": `Not Found: No pen with ID ${id} exists.`})
		return
	}

	// look up the pen at this offset
	let target_pen = pens.find(pen => pen.id == id)

	// a type of "undefined" means not found
	if (typeof target_pen == 'undefined')
	{
		resp.status(404).json({"error": `Not Found: No pen with ID ${id} exists.`})
		return
	}

	// otherwise, send the corresponding JSON
	resp.json(target_pen)
});

app.post("pens/new", (rep, resp) => {

})

app.delete("pens/delete/:id", (rep, resp) => {

})

// listen on the expected port
app.listen(8090);