//==================================================
// MODULE DECLARATIONS
//==================================================
// express
const express = require('express')
// filesystem
const fs = require('fs')
// ajv - JSON validation
const ajv_module = require('ajv')

//==================================================
// MODULE OBJECT INSTANTIATIONS
//==================================================
// express
const app = express()
// ajv
const ajv = new ajv_module()

//==================================================
// EXPRESS HANDLERS
//==================================================
// set up static dependency resolution
app.use(express.static("client"))

// expect JSON for all incoming requests
app.use(express.json())

//==================================================
// CONSTANTS
//==================================================
const LISTEN_PORT = 8090

//==================================================
// GLOBALS
//==================================================
// Array of pens, sorted by ID.
let pens = []
// Array of refills, sorted by ID.
let refills = []

// Highest pen ID in use. Used to generate successive IDs.
let max_pen_id;
// Highest refill ID in use. Used to generate successive IDs.
let max_refill_id;

function load()
{
	console.log(`Loading pens...`)

	// load pens and refills from files
	// we execute this synchronously because we're not listening yet, 
	// and hence do not care about blocking the event loop
	
	// load pens
	try 
	{
		pens = JSON.parse(fs.readFileSync('pens.json', 'utf8'));
	}
	catch (e)
	{	
		// ENOENT means the file doesn't exist; we swallow the exception for that
		// anything else indicates we have an issue 
		if (e.code !== 'ENOENT')
			throw e
	}

	console.log(`Loaded ${pens.length} pens.`)

	// load refills
	console.log(`Loading refills...`)

	try
	{
		refills = JSON.parse(fs.readFileSync('refills.json', 'utf8'));
	}
	catch (e)
	{	
		// ENOENT means the file doesn't exist; we swallow the exception for that
		// anything else indicates we have an issue 
		if (e.code !== 'ENOENT')
			throw e
	}

	console.log(`Loaded ${refills.length} refills.`)

	// set maximum IDs appropriately
	max_pen_id = pens.length > 0 ? pens[pens.length - 1].id : 0
	max_refill_id = refills.length > 0 ? refills[refills.length - 1].id : 0
}

//==================================================
// JSON VALIDATORS
//==================================================
let pen_schema = {
	type: "object",
	properties:
	{
		name: {type: "string"},
		type: {type: "string"},
		price: {type: "float"},
		width: {type: "integer"},
		colour: {type: "string"},
	},
	required=["name", "type", "width", "colour"],
	additionalProperties: true
}

const pen_validator = ajv.compile(pen_schema)

let refill_schema = {
	type: "object",
	properties:
	{
		name: {type: "string"},
		type: {type: "string"},
		price: {type: "float"},
		width: {type: "integer"},
		colour: {type: "string"},
	},
	required=["id", "name", "price", "width", "colour"],
	additionalProperties: true
}

const refill_validator = ajv.compile(refill_schema)

//==================================================
// UTILITY FUNCTIONS
//==================================================

function validate_element_id_from_request(req, resp, max_id)
{
	let id = parseInt(req.params.id, 10)

	// check whether integral ID was supplied
	if (isNaN(id))
	{
		resp.status(400).json({"error": `Bad request: ${req.params.id} is not a valid element ID.`})
		return
	}

	// check whether ID could ever been allocated
	// this is NOT a definitive check - we do not decrement the max ID at runtime
	if (id > max_id)
	{
		resp.status(404).json({"error": `Not Found: No element with ID ${id} exists.`})
		return
	}

	return id
}

function index_of_element_from_request(req, resp, arr, max_id)
{
	id = validate_element_id_from_request(req, resp, max_id)

	if (typeof id === 'undefined')
		return -1

	for (let i = 0; i < arr.length; ++i)
		if (arr[i].id == id)
			return i

	return -1
}

function get_element_from_request(req, resp, arr, max_id)
{
	id = validate_element_id_from_request(req, resp, max_id)

	if (typeof id == 'undefined')
		return

	// look up the element at this offset
	let elem = arr.find(elem => elem.id == id)

	// a type of "undefined" means not found
	if (typeof elem == 'undefined')
	{
		resp.status(404).json({"error": `Not Found: No element with ID ${id} exists.`})
		return
	}

	return elem
}

function delete_element_from_request(req, resp, arr, max_id)
{
	let delete_index = index_of_element_from_request(req, resp, arr, max_id)

	if (delete_index == -1)
		return

	// we use "splice" rather than pop and swap here to maintain the order, 
	// so that we don't have to manually sort the list when it's replicated
	removed = arr.splice(delete_index, 1)

	return removed[0]
}

//==================================================
// EXPRESS HTTP HANDLERS - PENS
//==================================================

/// <summary>GET handler for the list of all pens.
/// Simply replies with the JSON array of all pens.</summary>
app.get("/pens/list", (req, resp) => {
	resp.json(pens)
})

/// <summary>GET handler for single pen requests. Expects a numerical ID for a pen.
/// Replies with the JSON object corresponding to the pen with the sent ID, or else an appropriate error code and message.</summary>
/// <param="req">Client request.</param>
/// <param="resp">Server response structure.</param>
app.get("/pens/:id", (req, resp) => {
	let pen = get_element_from_request(req, resp, pens, max_pen_id)

	if (pen != 'undefined')
		resp.json(pen)
});

/// <summary>POST handler for creating a new pen.</summary>
app.post("pens/new", (req, resp) => {
	// check we have a valid pen
	if (!pen_validator(req.body))
		resp.status(400).json({"error": `Bad request: Your submission was not a valid pen.`})

	req.body.id = ++max_pen_id

	pens.push(req.body)

	resp.json({"success":`Added the ${req.body.name} as ID ${max_pen_id}.`})
})

/// <summary>DELETE handler for removing a pen.</summary>
app.delete("pens/delete/:id", (req, resp) => {
	let removed = delete_element_from_request(req, resp, pens, max_pen_id)	

	if (removed != 'undefined')
		resp.json(removed)
})

//==================================================
// EXPRESS HTTP HANDLERS - REFILLS
//==================================================

/// <summary>GET handler for the list of all refills.
/// Simply replies with the JSON array of all refills.</summary>
app.get("/refills/list", (req, resp) => {
	resp.json(refills)
})

/// <summary>GET handler for single refill requests. Expects a numerical ID for a refill.
/// Replies with the JSON object corresponding to the refill with the sent ID, or else an appropriate error code and message.</summary>
/// <param="req">Client request.</param>
/// <param="resp">Server response structure.</param>
app.get("/refills/:id", (req, resp) => {
	let refill = get_element_from_request(req, resp, refills, max_refill_id)

	if (refill != 'undefined')
		resp.json(refill)
});

/// <summary>POST handler for creating a new refill.</summary>
app.post("refills/new", (req, resp) => {
	// check we have a valid pen
	if (!refill_validator(req.body))
		resp.status(400).json({"error": `Bad request: Your submission was not a valid refill.`})

	req.body.id = ++max_refill_id

	refill_schema.push(req.body)

	resp.json({"success":`Added the ${req.body.name} as ID ${max_refill_id}.`})
})

/// <summary>DELETE handler for removing a refill.</summary>
app.delete("refills/delete/:id", (req, resp) => {
	let removed = delete_element_from_request(req, resp, refills, max_refill_id)	

	if (removed != 'undefined')
		resp.json(removed)
})

//==================================================
// EXECUTION
//==================================================

load()

// listen on the expected port
app.listen(LISTEN_PORT)
console.log(`Listening on port ${LISTEN_PORT}`)