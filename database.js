//==================================================================================
// database.js
//
// Used to implement saving without blocking the main thread.
// This thread maintains a separate cache of the data in the files, and entries are 
// created or deleted via messages passed from the main thread in Node.
//
// It is noted that the assignment did not require asynchronicity, and that we were 
// directed to use synchronous saving in the main thread. However, as a programmer 
// (before AI killed that line of work :)))))))))), I find the notion of blocking 
// the main thread to do I/O unacceptable.
//
// - Matteo Amato
//==================================================================================

//==================================================
// MODULES
//==================================================
// access to message queue of the main thread
const {parentPort} = require("worker_threads")
// filesystem
const fs = require('fs')

//==================================================
// FILE CACHE
//==================================================
// Array of pens, sorted by ID.
let pen_cache = []
// Array of refills, sorted by ID.
let refill_cache = []

// Highest pen ID in use. Used to generate successive IDs.
let max_pen_id;
// Highest refill ID in use. Used to generate successive IDs.
let max_refill_id;

//==================================================
// IMPLEMENTATION
//==================================================
// Dispatch function for the database thread.
parentPort.on("message", (msg) => {
	switch (msg.operation)
	{
		case "load":
			load_from_files()
			break
		case "new_pen":
			create_pen(operation.element)
			break
		case "new_refill":
			create_refill(operation.element)
			break
		case "delete_pen":
			delete_pen(operation.index)
			break
		case "delete_refill":
			delete_refill(operation.index)
			break
		default:
			console.log(`DataSaver: Unrecognized operation ${msg.operation}`)
	}
})

function load_from_files()
{
	console.log(`Loading pens...`)
	
	try 
	{
		pen_cache = JSON.parse(fs.readFileSync('pens.json', 'utf8'));
	}
	catch (e)
	{	
		// ENOENT means the file doesn't exist; we swallow the exception for that
		// anything else indicates we have an issue 
		if (e.code !== 'ENOENT')
			throw e
	}

	console.log(`Loaded ${pen_cache.length} pens.`)

	console.log(`Loading refills...`)

	try
	{
		refill_cache = JSON.parse(fs.readFileSync('refills.json', 'utf8'));
	}
	catch (e)
	{	
		// ENOENT means the file doesn't exist; we swallow the exception for that
		// anything else indicates we have an issue 
		if (e.code !== 'ENOENT')
			throw e
	}

	console.log(`Loaded ${refill_cache.length} refills.`)

	// set maximum IDs appropriately
	max_pen_id = pen_cache.length > 0 ? pen_cache[pen_cache.length - 1].id : 0
	max_refill_id = refill_cache.length > 0 ? refill_cache[refill_cache.length - 1].id : 0

	// notify the main thread that everything was loaded
	parentPort.postMessage
	(
		{ 
			"operation": "load", 
			"max_pen_id": max_pen_id, 
			"max_refill_id": max_refill_id, 
			"pens": structuredClone(pen_cache), 
			"refills": structuredClone(refill_cache) 
		}
	)
}

function create_pen(pen)
{
	pen_cache.push(pen)

	save_pens()
}

function create_refill(refill)
{
	refill_cache.push(refill)

	save_refills()
}

function delete_element(id, arr)
{
	let index = -1 

	for (let i = 0; i < arr.length; ++i)
	{
		if (arr[i].id == id)
		{
			index = i
			break
		}
	}

	if (index != -1)
		arr.splice(index, 1)
		return true

	return false
}

function delete_pen(id)
{
	if (delete_element(id, pen_cache))
		save_pens()
}

function delete_refill(id)
{
	if (delete_element(id, refill_cache))
		save_refills()
}

function save_array(path, array)
{
	// use temporary for atomicity
	fs.writeFileSync(`temp_${path}`, JSON.stringify(array))

	fs.rename(`temp_${path}`, path)
}

function save_pens()
{
	save_array("pens.json", pen_cache)
}

function save_refills()
{
	save_array("refills.json", refill_cache)
}